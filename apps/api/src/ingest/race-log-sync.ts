// The race log sync job (F2 US5, FR-009; research.md R9): once a day, stores each finished race
// not yet stored, with each clan's finish rank, tag, name and fame. Participants are validated and
// never stored. Then runs retention for the whole app, once a day (research.md R6).
import { battleTimeToIso } from "../battles/battle-id";
import type { RaceLogSyncMessage } from "../env";
import { normaliseTag } from "./client";
import { isUnchanged, keepRaw } from "./raw-store";
import { runRetention } from "./retention";
import type { RiverRaceLog } from "./schemas";
import { fetchStep, prepareF2, runSyncJob, type F2Deps, type F2Env } from "./sync-run";
import { z } from "zod";

export const FinishedRaceSchema = z.strictObject({
  race: z.strictObject({
    seasonId: z.number().int(),
    sectionIndex: z.number().int(),
    finishedAt: z.iso.datetime(),
    trophyChange: z.number().int().nullable(),
  }),
  clans: z.array(
    z.strictObject({
      rank: z.number().int(),
      clanTag: z.string(),
      name: z.string(),
      fame: z.number().int(),
    }),
  ),
});
export type FinishedRace = z.infer<typeof FinishedRaceSchema>;

/** Each finished race in a validated race log, with clan-level figures only. */
export function normaliseRaceLog(log: RiverRaceLog, clanTag: string): FinishedRace[] {
  const synced = normaliseTag(clanTag);
  return log.items.map((item) =>
    FinishedRaceSchema.parse({
      race: {
        seasonId: item.seasonId,
        sectionIndex: item.sectionIndex,
        finishedAt: battleTimeToIso(item.createdDate),
        trophyChange:
          item.standings.find((s) => normaliseTag(s.clan.tag) === synced)?.trophyChange ?? null,
      },
      clans: item.standings.map((s) => ({
        rank: s.rank,
        clanTag: normaliseTag(s.clan.tag),
        name: s.clan.name,
        fame: s.clan.fame,
      })),
    }),
  );
}

/** Stores each race once (one batch); returns how many were new. */
export async function storeFinishedRaces(
  db: D1Database,
  races: readonly FinishedRace[],
): Promise<number> {
  if (races.length === 0) return 0;
  const statements: D1PreparedStatement[] = [];
  const raceIndexes: number[] = [];
  for (const { race, clans } of races) {
    raceIndexes.push(statements.length);
    statements.push(
      db
        .prepare(
          `INSERT INTO finished_race (season_id, section_index, finished_at, trophy_change)
           VALUES (?, ?, ?, ?) ON CONFLICT (season_id, section_index) DO NOTHING`,
        )
        .bind(race.seasonId, race.sectionIndex, race.finishedAt, race.trophyChange),
      ...clans.map((c) =>
        db
          .prepare(
            `INSERT INTO finished_race_clan (race_id, rank, clan_tag, name, fame)
             SELECT (SELECT id FROM finished_race WHERE season_id = ? AND section_index = ?),
               ?, ?, ?, ? WHERE true ON CONFLICT DO NOTHING`,
          )
          .bind(race.seasonId, race.sectionIndex, c.rank, c.clanTag, c.name, c.fame),
      ),
    );
  }
  const results = await db.batch(statements);
  return raceIndexes.filter((i) => (results[i]?.meta.changes ?? 0) > 0).length;
}

export interface RaceLogSummary extends Record<string, unknown> {
  racesFetched: number | null;
  racesNew: number | null;
}

export interface RaceLogDeps extends F2Deps {
  /** Default: runRetention with the owner's tag. */
  retention?: (db: D1Database, now: Date) => Promise<unknown>;
}

export async function runRaceLogSync(
  env: F2Env,
  message: RaceLogSyncMessage,
  deps: RaceLogDeps = {},
) {
  const now = deps.now ?? (() => new Date());
  const ready = prepareF2(env, deps);
  const summary: RaceLogSummary = { racesFetched: null, racesNew: null };
  const endpoint = "riverracelog";
  return runSyncJob(
    env.DB,
    {
      kind: "race-log-sync",
      scheduledTime: message.scheduledTime,
      now,
      summary,
      ...("kind" in ready ? { prepareFailure: ready } : {}),
    },
    async (run) => {
      if ("kind" in ready) return;
      const { api, clanTag } = ready;
      try {
        await syncRaceLog();
      } catch {
        run.fail({ kind: "storage", endpoint });
      }
      // After the fetch, whatever its outcome, so a failure here is alerted too.
      try {
        const ownerTag = normaliseTag(env.CR_PLAYER_TAG);
        await (deps.retention ?? ((db, t) => runRetention(db, t, { ownerTag })))(run.db, now());
      } catch {
        run.fail({ kind: "retention" });
      }

      async function syncRaceLog() {
        const result = await fetchStep(run, endpoint, clanTag, () =>
          api.fetchRiverRaceLog(clanTag),
        );
        if (!result) return;
        summary.racesFetched = result.data.items.length;
        const ref = { endpoint, tag: clanTag } as const;
        if (await isUnchanged(run.db, ref, result.raw)) {
          summary.racesNew = 0;
          return;
        }
        summary.racesNew = await storeFinishedRaces(run.db, normaliseRaceLog(result.data, clanTag));
        await keepRaw(run.db, { ...ref, fetchedAt: result.fetchedAt, raw: result.raw });
      }
    },
  );
}
