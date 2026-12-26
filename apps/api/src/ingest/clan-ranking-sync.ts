// The UK clan ranking job (specs/003-today-screen FR-014, FR-015, research.md R7): every hour,
// appends the configured clan's place in the ranking by clan score. No other clan's data is stored
// outside the raw response.
import type { ClanRankingSyncMessage } from "../env";
import { normaliseTag } from "./client";
import { keepRaw } from "./raw-store";
import { rankingCutoff } from "./retention";
import type { ClanRankings } from "./schemas";
import { fetchStep, prepareF2, runSyncJob, type F2Deps, type F2Env } from "./sync-run";

/** The game's location ID for the United Kingdom (ADR-0002, Phase 0 spike). */
export const UK_LOCATION_ID = 57000248;

/** The clan's rank in a validated list, or null when it isn't listed. */
export function rankOf(list: ClanRankings, clanTag: string): number | null {
  return list.items.find((c) => normaliseTag(c.tag) === clanTag)?.rank ?? null;
}

/**
 * Appends the ranking record of one fetch, once. A replayed response old enough for retention to
 * delete its record at once is not stored.
 */
export async function storeRanking(
  db: D1Database,
  clanTag: string,
  list: ClanRankings,
  fetchedAt: string,
  now: Date,
): Promise<void> {
  if (fetchedAt <= rankingCutoff(now)) return;
  await db
    .prepare(
      `INSERT INTO clan_ranking (clan_tag, fetched_at, rank, clans_listed) VALUES (?, ?, ?, ?)
       ON CONFLICT DO NOTHING`,
    )
    .bind(clanTag, fetchedAt, rankOf(list, clanTag), list.items.length)
    .run();
}

export interface ClanRankingSummary extends Record<string, unknown> {
  listed: boolean | null;
  clansListed: number | null;
}

export async function runClanRankingSync(
  env: F2Env,
  message: ClanRankingSyncMessage,
  deps: F2Deps = {},
) {
  const now = deps.now ?? (() => new Date());
  const ready = prepareF2(env, deps);
  const summary: ClanRankingSummary = { listed: null, clansListed: null };
  const endpoint = "clanrankings";
  return runSyncJob(
    env.DB,
    {
      kind: "clan-ranking-sync",
      scheduledTime: message.scheduledTime,
      now,
      summary,
      ...("kind" in ready ? { prepareFailure: ready } : {}),
    },
    async (run) => {
      if ("kind" in ready) return;
      const { api, clanTag } = ready;
      const result = await fetchStep(run, endpoint, clanTag, () =>
        api.fetchClanRankings(UK_LOCATION_ID),
      );
      if (!result) return;
      const { data, fetchedAt, raw } = result;
      summary.listed = rankOf(data, clanTag) !== null;
      summary.clansListed = data.items.length;
      await storeRanking(run.db, clanTag, data, fetchedAt, now());
      await keepRaw(run.db, { endpoint, tag: clanTag, fetchedAt, raw });
    },
  );
}
