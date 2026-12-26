// Loads the Today screen's panels from D1 (specs/003-today-screen research.md R1). Each panel has
// its own loader, run in parallel in its own `try`, so one that fails can't hide the others
// (FR-011). Reads stored data only: never the game API or the news site (FR-013).
import { z } from "zod";
import {
  findNemesis,
  isOneDeckBattle,
  lossPercent,
  type OneDeckBattle,
} from "../deck-doctor/loss-rates";
import type { Env } from "../env";
import { normaliseTag } from "../ingest/client";
import { TodaySchema, type PanelName, type Today } from "./contract";
import { isStale, NEWS_WINDOW_MS, SYNC_WINDOW_MS } from "./freshness";
import { racePosition, type RacingClan } from "./race-position";
import { rankMovement } from "./rank-movement";
import { isBaseline, ukMidnight } from "./uk-time";
import { decksLeft, isWarPeriod, warDayEnd, type PeriodSnapshot } from "./war-day";

export type TodayEnv = Pick<Env, "DB" | "CR_CLAN_TAG" | "CR_PLAYER_TAG">;

/** What every loader needs. The tags are read inside a loader, so a bad one fails only its panel. */
export interface TodayContext {
  db: D1Database;
  now: Date;
  /** The start of today in the UK. */
  midnight: Date;
  ownerTag: () => string;
  clanTag: () => string;
}

export type PanelLoaders = {
  [P in PanelName]: (ctx: TodayContext) => Promise<Today[P]>;
};

/** Fetch time and out-of-date mark for data from the game API's jobs. */
const synced = (ctx: TodayContext, fetchedAt: string) => ({
  fetchedAt,
  stale: isStale(fetchedAt, ctx.now, SYNC_WINDOW_MS),
});

interface RaceSnapshotRow extends PeriodSnapshot {
  id: number;
  periodType: string;
}

/** The configured clan's latest race snapshot. */
function latestRace(ctx: TodayContext): Promise<RaceSnapshotRow | null> {
  return ctx.db
    .prepare(
      `SELECT id, taken_at AS takenAt, period_type AS periodType, period_index AS periodIndex
       FROM race_snapshot WHERE clan_tag = ? ORDER BY taken_at DESC LIMIT 1`,
    )
    .bind(ctx.clanTag())
    .first<RaceSnapshotRow>();
}

const RACE_HISTORY_MS = 7 * 86_400_000;

/** War decks left and when the war day ends (FR-003 to FR-005). */
async function war(ctx: TodayContext): Promise<Today["war"]> {
  const latest = await latestRace(ctx);
  if (!latest) return { status: "no_data" };
  const fetched = synced(ctx, latest.takenAt);
  if (latest.periodType === "none") return { status: "no_race", ...fetched };
  if (!isWarPeriod(latest.periodType)) return { status: "training", ...fetched };

  const [mine, history] = await Promise.all([
    ctx.db
      .prepare(
        `SELECT decks_used_today AS used FROM race_participant WHERE snapshot_id = ? AND tag = ?`,
      )
      .bind(latest.id, ctx.ownerTag())
      .first<{ used: number }>(),
    ctx.db
      .prepare(
        `SELECT taken_at AS takenAt, period_index AS periodIndex FROM race_snapshot
         WHERE clan_tag = ? AND taken_at >= ? ORDER BY taken_at`,
      )
      .bind(ctx.clanTag(), new Date(ctx.now.getTime() - RACE_HISTORY_MS).toISOString())
      .all<PeriodSnapshot>(),
  ]);
  if (!mine) return { status: "not_in_race", ...fetched };
  const endsAt = warDayEnd(history.results.length > 0 ? history.results : [latest]);
  if (endsAt <= ctx.now) return { status: "waiting", ...fetched };
  return {
    status: "war_day",
    decksLeft: decksLeft(mine.used),
    endsAt: endsAt.toISOString(),
    ...fetched,
  };
}

/** The clan's position in the race (FR-006). */
async function race(ctx: TodayContext): Promise<Today["race"]> {
  const latest = await latestRace(ctx);
  if (!latest) return { status: "no_data" };
  const fetched = synced(ctx, latest.takenAt);
  if (latest.periodType === "none") return { status: "no_race", ...fetched };
  const { results } = await ctx.db
    .prepare(
      `SELECT clan_tag AS clanTag, fame, finish_time AS finishTime FROM race_clan
       WHERE snapshot_id = ?`,
    )
    .bind(latest.id)
    .all<RacingClan>();
  const place = racePosition(results, ctx.clanTag());
  if (!place) throw new Error("The clan is not in its own race snapshot");
  if (place.position === null) return { status: "not_moving", clans: place.clans, ...fetched };
  return { status: "ok", ...place, ...fetched };
}

/**
 * The latest profile snapshot, and trophies compared with the last one at or before midnight UK
 * time (FR-007). Nothing fetched since midnight means no change yet.
 */
async function trophies(ctx: TodayContext): Promise<Today["trophies"]> {
  const upTo = (time: Date) =>
    ctx.db
      .prepare(
        `SELECT taken_at AS takenAt, trophies FROM profile_snapshot
         WHERE player_tag = ? AND taken_at <= ? ORDER BY taken_at DESC LIMIT 1`,
      )
      .bind(ctx.ownerTag(), time.toISOString())
      .first<{ takenAt: string; trophies: number }>();
  const [latest, before] = await Promise.all([upTo(ctx.now), upTo(ctx.midnight)]);
  if (!latest) return { status: "no_data" };
  const baseline = before && isBaseline(before.takenAt, ctx.midnight) ? before : null;
  return {
    status: "ok",
    trophies: latest.trophies,
    change: baseline ? latest.trophies - baseline.trophies : null,
    ...synced(ctx, latest.takenAt),
  };
}

/**
 * The owner's battles. Starts from the owner's rows (battle_player_role_tag_idx) and CROSS JOIN
 * keeps SQLite to that order: starting from battle would read every clanmate's battle (R5).
 */
const OWNER_BATTLES = `battle_player me CROSS JOIN battle b ON b.battle_id = me.battle_id
  WHERE me.role = 'owner' AND me.tag = ?`;

/**
 * Fetch time of the owner's battles: the latest battle sync that stored a battle log. A battle's
 * own time would look old whenever the owner hasn't played. Null before the first one.
 */
async function battlesFetched(ctx: TodayContext) {
  const run = await ctx.db
    .prepare(
      `SELECT started_at AS startedAt FROM sync_run
       WHERE kind = 'battle-sync' AND battles_new IS NOT NULL ORDER BY started_at DESC LIMIT 1`,
    )
    .first<{ startedAt: string }>();
  return run && synced(ctx, run.startedAt);
}

type Result = "win" | "loss" | "draw";

/** Wins, losses and draws since midnight UK time, over every type of battle (FR-008). */
async function record(ctx: TodayContext): Promise<Today["record"]> {
  const query = ctx.db
    .prepare(
      `SELECT b.result AS result, count(*) AS n FROM ${OWNER_BATTLES} AND b.battle_time >= ?
       GROUP BY b.result`,
    )
    .bind(ctx.ownerTag(), ctx.midnight.toISOString());
  const [fetched, { results }] = await Promise.all([
    battlesFetched(ctx),
    query.all<{ result: Result; n: number }>(),
  ]);
  if (!fetched) return { status: "no_data" };
  const count = (result: Result) => results.find((r) => r.result === result)?.n ?? 0;
  const [wins, losses, draws] = [count("win"), count("loss"), count("draw")];
  return { status: "ok", wins, losses, draws, battles: wins + losses + draws, ...fetched };
}

/** The owner's 5 most recent battles, whatever day they were played (FR-009). */
async function lastBattles(ctx: TodayContext): Promise<Today["lastBattles"]> {
  const query = ctx.db
    .prepare(
      `SELECT b.result AS result FROM ${OWNER_BATTLES}
       ORDER BY b.battle_time DESC, b.battle_id LIMIT 5`,
    )
    .bind(ctx.ownerTag());
  const [fetched, { results }] = await Promise.all([
    battlesFetched(ctx),
    query.all<{ result: Result }>(),
  ]);
  if (!fetched) return { status: "no_data" };
  return { status: "ok", results: results.map((r) => r.result), ...fetched };
}

const NEMESIS_WINDOW_MS = 30 * 86_400_000;
const CardIdsSchema = z.array(z.object({ id: z.int() }));

interface DeckRow {
  id: string;
  type: string;
  result: Result;
  role: "owner" | "teammate" | "opponent";
  cards: string;
}

/** The owner's battles since `from` in which each side had one player with one deck. */
async function oneDeckBattles(ctx: TodayContext, from: Date): Promise<OneDeckBattle[]> {
  const { results } = await ctx.db
    .prepare(
      `SELECT b.battle_id AS id, b.type AS type, b.result AS result, p.role AS role, p.cards AS cards
       FROM battle_player me
         CROSS JOIN battle b ON b.battle_id = me.battle_id
         CROSS JOIN battle_player p ON p.battle_id = me.battle_id
       WHERE me.role = 'owner' AND me.tag = ? AND b.battle_time >= ?`,
    )
    .bind(ctx.ownerTag(), from.toISOString())
    .all<DeckRow>();
  const battles = new Map<
    string,
    { type: string; result: Result; ownerDecks: number[][]; opponentDecks: number[][] }
  >();
  for (const { id, type, result, role, cards } of results) {
    const battle = battles.get(id) ?? { type, result, ownerDecks: [], opponentDecks: [] };
    battles.set(id, battle);
    const deck = CardIdsSchema.parse(JSON.parse(cards)).map((c) => c.id);
    (role === "opponent" ? battle.opponentDecks : battle.ownerDecks).push(deck);
  }
  return [...battles.values()]
    .filter(isOneDeckBattle)
    .map(({ result, opponentDecks }) => ({ result, opponentCards: opponentDecks[0] ?? [] }));
}

/** The card the owner loses to most, over the last 30 days (FR-010). */
async function nemesis(ctx: TodayContext): Promise<Today["nemesis"]> {
  const fetched = await battlesFetched(ctx);
  if (!fetched) return { status: "no_data" };
  const from = new Date(ctx.now.getTime() - NEMESIS_WINDOW_MS);
  const found = findNemesis(await oneDeckBattles(ctx, from));
  if ("reason" in found) return { status: "none", reason: found.reason, ...fetched };
  const card = await ctx.db
    .prepare("SELECT name FROM card WHERE id = ?")
    .bind(found.cardId)
    .first<{ name: string }>();
  if (!card) return { status: "name_unavailable", ...fetched };
  return {
    status: "ok",
    card: card.name,
    lossPercent: lossPercent(found.card),
    battles: found.card.battles,
    overallLossPercent: lossPercent(found.overall),
    overallBattles: found.overall.battles,
    ...fetched,
  };
}

interface RankingRow {
  fetchedAt: string;
  rank: number | null;
  clansListed: number;
}

/** The clan's UK rank, and the places moved since midnight UK time (FR-012). */
async function ukRank(ctx: TodayContext): Promise<Today["ukRank"]> {
  const upTo = (time: Date) =>
    ctx.db
      .prepare(
        `SELECT fetched_at AS fetchedAt, rank, clans_listed AS clansListed FROM clan_ranking
         WHERE clan_tag = ? AND fetched_at <= ? ORDER BY fetched_at DESC LIMIT 1`,
      )
      .bind(ctx.clanTag(), time.toISOString())
      .first<RankingRow>();
  const [latest, before] = await Promise.all([upTo(ctx.now), upTo(ctx.midnight)]);
  if (!latest) return { status: "no_data" };
  const { rank, clansListed } = latest;
  const fetched = synced(ctx, latest.fetchedAt);
  if (rank === null) return { status: "not_listed", clansListed, ...fetched };
  const baseline = before && isBaseline(before.fetchedAt, ctx.midnight) ? before : null;
  const movement = baseline && rankMovement(baseline.rank, rank);
  return { status: "ok", rank, clansListed, movement, ...fetched };
}

/**
 * The newest official headline (FR-017). It is as fresh as the last news run that read one; a post
 * itself may be weeks old.
 */
async function headline(ctx: TodayContext): Promise<Today["headline"]> {
  const [post, run] = await Promise.all([
    ctx.db
      .prepare("SELECT title, published_on AS publishedOn, link FROM headline")
      .first<{ title: string; publishedOn: string; link: string }>(),
    ctx.db
      .prepare(
        `SELECT 1 AS found FROM sync_run
         WHERE kind = 'news-sync' AND outcome = 'success' AND started_at >= ?
         ORDER BY started_at DESC LIMIT 1`,
      )
      .bind(new Date(ctx.now.getTime() - NEWS_WINDOW_MS).toISOString())
      .first<{ found: number }>(),
  ]);
  if (!post) return { status: "no_data" };
  return { status: "ok", ...post, stale: run === null };
}

const LOADERS: PanelLoaders = {
  war,
  race,
  trophies,
  record,
  lastBattles,
  nemesis,
  ukRank,
  headline,
};

/** Every panel at `now`. Tests replace single loaders. */
export async function loadToday(
  env: TodayEnv,
  now: Date,
  overrides: Partial<PanelLoaders> = {},
): Promise<Today> {
  const loaders = { ...LOADERS, ...overrides };
  const ctx: TodayContext = {
    db: env.DB,
    now,
    midnight: ukMidnight(now),
    ownerTag: () => normaliseTag(env.CR_PLAYER_TAG),
    clanTag: () => normaliseTag(env.CR_CLAN_TAG),
  };

  // Validated panel by panel, so one that breaks the contract fails alone and is never sent.
  async function panel<P extends PanelName>(name: P): Promise<Today[P]> {
    try {
      const schema = TodaySchema.shape[name] as unknown as z.ZodType<Today[P]>;
      return schema.parse(await loaders[name](ctx));
    } catch {
      // The error may quote stored data: log the panel's name only.
      console.warn(JSON.stringify({ event: "today.panel_failed", panel: name }));
      return { status: "error" } as Today[P];
    }
  }

  const [war, race, trophies, record, lastBattles, nemesis, ukRank, headline] = await Promise.all([
    panel("war"),
    panel("race"),
    panel("trophies"),
    panel("record"),
    panel("lastBattles"),
    panel("nemesis"),
    panel("ukRank"),
    panel("headline"),
  ]);
  return {
    generatedAt: now.toISOString(),
    war,
    race,
    trophies,
    record,
    lastBattles,
    nemesis,
    ukRank,
    headline,
  };
}
