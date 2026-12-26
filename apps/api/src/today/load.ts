// Loads the Today screen's panels from D1 (specs/003-today-screen research.md R1). Each panel has
// its own loader, run in parallel in its own `try`, so one that fails can't hide the others
// (FR-011). Reads stored data only: never the game API or the news site (FR-013).
import type { z } from "zod";
import type { Env } from "../env";
import { normaliseTag } from "../ingest/client";
import { TodaySchema, type PanelName, type Today } from "./contract";
import { isStale, SYNC_WINDOW_MS } from "./freshness";
import { racePosition, type RacingClan } from "./race-position";
import { ukMidnight } from "./uk-time";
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

const noData = () => Promise.resolve({ status: "no_data" as const });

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

const LOADERS: PanelLoaders = {
  war,
  race,
  trophies: noData,
  record: noData,
  lastBattles: noData,
  nemesis: noData,
  ukRank: noData,
  headline: noData,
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
