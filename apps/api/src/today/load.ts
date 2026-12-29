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
import type { ModeClass } from "../battles/normalise";
import { costIn } from "../deck-doctor/deck-figures";
import { winConditionOf } from "../deck-doctor/ladder";
import { shownCard, type StoredCard, type StoredCards } from "../deck-doctor/views";
import type { Env } from "../env";
import { normaliseTag } from "../ingest/client";
import { TodaySchema, type PanelName, type Today } from "./contract";
import { isStale, NEWS_WINDOW_MS, SYNC_WINDOW_MS } from "./freshness";
import { inRaceOrder, racePosition, type RacingClan } from "./race-position";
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
      `SELECT clan_tag AS clanTag, name, fame, finish_time AS finishTime FROM race_clan
       WHERE snapshot_id = ?`,
    )
    .bind(latest.id)
    .all<RacingClan & { name: string }>();
  const place = racePosition(results, ctx.clanTag());
  if (!place) throw new Error("The clan is not in its own race snapshot");
  const bars = inRaceOrder(results).map(({ clanTag, name, fame }) => ({
    name,
    fame,
    own: clanTag === ctx.clanTag(),
  }));
  if (place.position === null) {
    return { status: "not_moving", clans: place.clans, bars, ...fetched };
  }
  return { status: "ok", ...place, bars, ...fetched };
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

type Result = "win" | "loss" | "draw";

interface OwnerBattle {
  row: number;
  id: string;
  time: string;
  type: string;
  modeClass: ModeClass;
  result: Result;
  ownCrowns: number;
  opponentCrowns: number;
  trophyChange: number | null;
}

const BATTLE_PAGE = 200;

/**
 * One page of the owner's battles, the last stored first. Starts from the owner's rows
 * (battle_player_role_tag_idx, which SQLite also keeps in rowid order) and CROSS JOIN keeps it to
 * that: starting from battle would read every clanmate's battle, and sorting by time would read
 * every battle the owner ever played (research.md R5).
 */
async function ownerBattlePage(ctx: TodayContext, beforeRow: number): Promise<OwnerBattle[]> {
  const { results } = await ctx.db
    .prepare(
      `SELECT me.rowid AS row, b.battle_id AS id, b.battle_time AS time, b.type AS type,
         b.mode_class AS modeClass, b.result AS result, b.owner_crowns AS ownCrowns,
         b.opponent_crowns AS opponentCrowns, me.trophy_change AS trophyChange
       FROM battle_player me CROSS JOIN battle b ON b.battle_id = me.battle_id
       WHERE me.role = 'owner' AND me.tag = ? AND me.rowid < ?
       ORDER BY me.rowid DESC LIMIT ${String(BATTLE_PAGE)}`,
    )
    .bind(ctx.ownerTag(), beforeRow)
    .all<OwnerBattle>();
  return results;
}

/**
 * The owner's battles since `from`. Battles are stored within minutes of being played, give or take
 * a replay, so a whole page of older ones means there are no more to find.
 */
async function ownerBattlesSince(ctx: TodayContext, from: Date): Promise<OwnerBattle[]> {
  const found: OwnerBattle[] = [];
  let beforeRow = Number.MAX_SAFE_INTEGER;
  for (;;) {
    const page = await ownerBattlePage(ctx, beforeRow);
    const recent = page.filter((battle) => battle.time >= from.toISOString());
    found.push(...recent);
    const last = page.at(-1);
    if (!last || page.length < BATTLE_PAGE || recent.length === 0) return found;
    beforeRow = last.row;
  }
}

/**
 * The run log by start time. Without the hint SQLite scans and sorts all of it (about 30,000 rows
 * over 90 days) to find the newest run of a kind.
 */
const RUNS = "sync_run INDEXED BY sync_run_started_at_idx";

/**
 * Fetch time of the owner's battles: the latest battle sync that stored a battle log. A battle's
 * own time would look old whenever the owner hasn't played. Null before the first one.
 */
async function battlesFetched(ctx: TodayContext) {
  const run = await ctx.db
    .prepare(
      `SELECT started_at AS startedAt FROM ${RUNS}
       WHERE kind = 'battle-sync' AND battles_new IS NOT NULL ORDER BY started_at DESC LIMIT 1`,
    )
    .first<{ startedAt: string }>();
  return run && synced(ctx, run.startedAt);
}

/** Wins, losses and draws since midnight UK time, over every type of battle (FR-008). */
async function record(ctx: TodayContext): Promise<Today["record"]> {
  const fetched = await battlesFetched(ctx);
  if (!fetched) return { status: "no_data" };
  const battles = await ownerBattlesSince(ctx, ctx.midnight);
  const count = (result: Result) => battles.filter((b) => b.result === result).length;
  return {
    status: "ok",
    wins: count("win"),
    losses: count("loss"),
    draws: count("draw"),
    battles: battles.length,
    ...fetched,
  };
}

const lastBattleMode = ({ type, modeClass }: OwnerBattle) =>
  modeClass !== "ladder_pol" ? modeClass : type === "pathOfLegend" ? "path_of_legends" : "ladder";

/** The owner's 5 most recent battles, whatever day they were played (FR-009; F4b FR-031). */
async function lastBattles(ctx: TodayContext): Promise<Today["lastBattles"]> {
  const fetched = await battlesFetched(ctx);
  if (!fetched) return { status: "no_data" };
  const battles = await ownerBattlePage(ctx, Number.MAX_SAFE_INTEGER);
  battles.sort((a, b) => b.time.localeCompare(a.time) || a.id.localeCompare(b.id));
  const last = battles.slice(0, 5);
  const decks = await decksIn(ctx, last);
  const opposing = (battle: OwnerBattle) => {
    const { ownerDecks, opponentDecks } = decks.get(battle.id) ?? NO_DECKS;
    const one = isOneDeckBattle({ type: battle.type, ownerDecks, opponentDecks });
    return one ? (opponentDecks[0] ?? null) : null;
  };
  const cards = await storedCards(
    ctx,
    last.flatMap((battle) => opposing(battle) ?? []),
  );
  const opponent = (battle: OwnerBattle) => {
    const deck = opposing(battle);
    if (!deck) return { status: "not_shown" as const };
    const card = winConditionOf(deck, costIn(cards));
    return card === null
      ? { status: "none" as const }
      : { status: "win_condition" as const, card: shownCard(cards, card) };
  };
  return {
    status: "ok",
    battles: last.map((battle) => ({
      time: battle.time,
      result: battle.result,
      ownCrowns: battle.ownCrowns,
      opponentCrowns: battle.opponentCrowns,
      mode: lastBattleMode(battle),
      trophyChange: battle.trophyChange,
      opponent: opponent(battle),
    })),
    ...fetched,
  };
}

/** The stored cards with these IDs. */
async function storedCards(ctx: TodayContext, ids: readonly number[]): Promise<StoredCards> {
  const { results } = await ctx.db
    .prepare(
      `SELECT id, name, elixir_cost AS elixirCost, picture, picture_evolution AS pictureEvolution,
         picture_hero AS pictureHero FROM card WHERE id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(ids))
    .all<StoredCard & { id: number }>();
  return new Map(results.map(({ id, ...card }) => [id, card]));
}

const NEMESIS_WINDOW_MS = 30 * 86_400_000;
const CardIdsSchema = z.array(z.object({ id: z.int() }));

interface DeckRow {
  id: string;
  role: "owner" | "teammate" | "opponent";
  cards: string;
}

interface Decks {
  ownerDecks: number[][];
  opponentDecks: number[][];
}
const NO_DECKS: Decks = { ownerDecks: [], opponentDecks: [] };

/** Each battle's decks on both sides, by battle ID. */
async function decksIn(ctx: TodayContext, battles: readonly OwnerBattle[]) {
  const { results } = await ctx.db
    .prepare(
      `SELECT battle_id AS id, role, cards FROM battle_player
       WHERE battle_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(battles.map((b) => b.id)))
    .all<DeckRow>();
  const decks = new Map(
    battles.map((b): [string, Decks] => [b.id, { ownerDecks: [], opponentDecks: [] }]),
  );
  for (const { id, role, cards } of results) {
    const deck = CardIdsSchema.parse(JSON.parse(cards)).map((c) => c.id);
    decks.get(id)?.[role === "opponent" ? "opponentDecks" : "ownerDecks"].push(deck);
  }
  return decks;
}

/** The owner's battles since `from` in which each side had one player with one deck. */
async function oneDeckBattles(ctx: TodayContext, from: Date): Promise<OneDeckBattle[]> {
  const battles = await ownerBattlesSince(ctx, from);
  const decks = await decksIn(ctx, battles);
  return battles
    .map(({ id, type, result }) => ({ type, result, ...(decks.get(id) ?? NO_DECKS) }))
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
  const cards = await storedCards(ctx, [found.cardId]);
  if (!cards.has(found.cardId)) return { status: "name_unavailable", ...fetched };
  return {
    status: "ok",
    card: shownCard(cards, found.cardId),
    lossPercent: lossPercent(found.card),
    losses: found.card.losses,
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
        `SELECT 1 AS found FROM ${RUNS}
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
