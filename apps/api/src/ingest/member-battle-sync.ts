// The member battle sync job (F2 US4, FR-010, FR-011; contracts/sync-jobs.md): one run per queue
// message of at most 10 clan members. Fetches each one's battle log (never the owner's: F1 does
// that), stores each battle once under F1's battle ID, keeps the raw response and quarantines an
// invalid one. One player's failure never stops the others; the run then fails. Never logs a tag.
import { importBattleIdKey, MissingBattleIdKeyError } from "../battles/battle-id";
import { storeMemberBattleLog } from "../battles/store";
import type { Env, MemberBattleSyncMessage } from "../env";
import { normaliseTag } from "./client";
import { isUnchanged, keepRaw } from "./raw-store";
import { fetchStep, prepareF2, runSyncJob, type F2Deps, type F2Env, type JobRun } from "./sync-run";

export interface MemberBattleSummary extends Record<string, unknown> {
  players: number;
  playersFailed: number;
  battlesFetched: number;
  battlesNew: number;
}

interface Ready {
  run: JobRun<MemberBattleSummary>;
  api: NonNullable<F2Deps["api"]>;
  key: CryptoKey;
  ownerTag: string;
}

/** One player's log. Returns false when it could not be synced (the reason is recorded). */
async function syncPlayer(ready: Ready, tag: string): Promise<boolean> {
  const { run, api, key, ownerTag } = ready;
  const result = await fetchStep(run, "battlelog", tag, () => api.fetchBattleLog(tag));
  if (!result) return false;
  try {
    const ref = { endpoint: "battlelog", tag } as const;
    if (await isUnchanged(run.db, ref, result.raw)) {
      run.summary.battlesFetched += result.data.length;
      return true;
    }
    const counts = await storeMemberBattleLog(
      run.db,
      key,
      ownerTag,
      tag,
      result.data,
      result.fetchedAt,
    );
    // Kept after the battles, so a failed store is retried from the next fetch, not skipped.
    await keepRaw(run.db, { ...ref, fetchedAt: result.fetchedAt, raw: result.raw });
    run.summary.battlesFetched += counts.fetched;
    run.summary.battlesNew += counts.new;
    if (counts.fetched > 0 && counts.new === counts.fetched) {
      run.log("warn", "member_battle_sync.possible_gap", { battlesFetched: counts.fetched });
    }
    return true;
  } catch {
    run.fail({ kind: "storage", endpoint: "battlelog" });
    return false;
  }
}

export async function runMemberBattleSync(
  env: F2Env & Pick<Env, "BATTLE_ID_KEY">,
  message: MemberBattleSyncMessage,
  deps: F2Deps = {},
) {
  const now = deps.now ?? (() => new Date());
  const ready = prepareF2(env, deps);
  let key: CryptoKey | undefined;
  let prepareFailure = "kind" in ready ? ready : undefined;
  if (!prepareFailure) {
    try {
      key = await importBattleIdKey(env);
    } catch (err) {
      prepareFailure =
        err instanceof MissingBattleIdKeyError
          ? { kind: "missing_battle_id_key" }
          : { kind: "storage" };
    }
  }
  const ownerTag = normaliseTag(env.CR_PLAYER_TAG);
  const tags = message.tags.filter((t) => {
    try {
      return normaliseTag(t) !== ownerTag;
    } catch {
      return true; // An invalid tag fails its own fetch.
    }
  });
  const summary: MemberBattleSummary = {
    players: tags.length,
    playersFailed: 0,
    battlesFetched: 0,
    battlesNew: 0,
  };
  return runSyncJob(
    env.DB,
    {
      kind: "member-battle-sync",
      scheduledTime: message.scheduledTime,
      now,
      summary,
      ...(prepareFailure ? { prepareFailure } : {}),
    },
    async (run) => {
      if ("kind" in ready || !key) return;
      for (const tag of tags) {
        const ok = await syncPlayer({ run, api: ready.api, key, ownerTag }, tag);
        if (!ok) summary.playersFailed++;
      }
    },
  );
}
