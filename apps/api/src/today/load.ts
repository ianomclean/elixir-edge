// Loads the Today screen's panels from D1 (specs/003-today-screen research.md R1). Each panel has
// its own loader, run in parallel in its own `try`, so one that fails can't hide the others
// (FR-011). Reads stored data only: never the game API or the news site (FR-013).
import type { z } from "zod";
import type { Env } from "../env";
import { normaliseTag } from "../ingest/client";
import { TodaySchema, type PanelName, type Today } from "./contract";
import { ukMidnight } from "./uk-time";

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

const LOADERS: PanelLoaders = {
  war: noData,
  race: noData,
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
