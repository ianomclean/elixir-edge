// The river race sync job (F2 US1, contracts/sync-jobs.md): one run per queue message. Fetches the
// current river race, appends a snapshot on every valid fetch, keeps the raw response, quarantines
// an invalid one and records the run. A clan in no race gets a `none` snapshot.
import type { RiverRaceSyncMessage } from "../env";
import { GameApiError, type GameApiClient } from "./client";
import { keepRaw } from "./raw-store";
import { noRaceRows, normaliseRace, storeRaceSnapshot } from "./river-race";
import {
  apiFailure,
  prepareF2,
  quarantineFailed,
  runSyncJob,
  type F2Deps,
  type F2Env,
} from "./sync-run";

export interface RiverRaceSummary extends Record<string, unknown> {
  periodType: string | null;
  clans: number | null;
  participants: number | null;
}

export async function runRiverRaceSync(
  env: F2Env,
  message: RiverRaceSyncMessage,
  deps: F2Deps = {},
) {
  const now = deps.now ?? (() => new Date());
  const ready = prepareF2(env, deps);
  const summary: RiverRaceSummary = { periodType: null, clans: null, participants: null };
  const endpoint = "currentriverrace";
  return runSyncJob(
    env.DB,
    {
      kind: "river-race-sync",
      scheduledTime: message.scheduledTime,
      now,
      summary,
      ...("kind" in ready ? { prepareFailure: ready } : {}),
    },
    async (run) => {
      if ("kind" in ready) return;
      const { api, clanTag } = ready;
      let result: Awaited<ReturnType<GameApiClient["fetchCurrentRiverRace"]>>;
      try {
        result = await api.fetchCurrentRiverRace(clanTag);
      } catch (err) {
        if (err instanceof GameApiError && err.status === 404) {
          await storeRaceSnapshot(run.db, noRaceRows(clanTag, now().toISOString()));
          summary.periodType = "none";
          return;
        }
        run.fail(apiFailure(err, endpoint));
        return;
      }
      if (!result.ok) {
        await quarantineFailed(run, endpoint, clanTag, result);
        return;
      }
      const rows =
        result.data.state === "notInWar"
          ? noRaceRows(clanTag, result.fetchedAt)
          : normaliseRace(result.data, clanTag, result.fetchedAt);
      await storeRaceSnapshot(run.db, rows);
      // Kept after the snapshot, as in F1; an unchanged body is not kept again.
      await keepRaw(run.db, {
        endpoint,
        tag: clanTag,
        fetchedAt: result.fetchedAt,
        raw: result.raw,
      });
      summary.periodType = rows.snapshot.periodType;
      summary.clans = rows.clans.length;
      summary.participants = rows.participants.length;
    },
  );
}
