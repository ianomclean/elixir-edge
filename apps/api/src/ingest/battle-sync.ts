// The battle-sync job (contracts/battle-sync-job.md): one run per queue message. Fetches the
// owner's battle log, stores each battle once, keeps the raw response, quarantines an invalid
// one, records the run in sync_run and logs counts only. Never logs a body, name, tag or secret.
import { importBattleIdKey, MissingBattleIdKeyError } from "../battles/battle-id";
import { storeBattleLog } from "../battles/store";
import type { BattleSyncMessage, Env } from "../env";
import {
  gameApiFromEnv,
  GameApiError,
  MissingApiKeyError,
  normaliseTag,
  type FetchResult,
  type GameApiClient,
} from "./client";
import { normaliseProfile, storeSnapshot } from "./profile";
import { isUnchanged, keepRaw, quarantine, type Endpoint } from "./raw-store";
import { replayQuarantine, replayRaw, type ReplaySchemas } from "./replay";

export type SyncErrorKind =
  | "api_error"
  | "validation"
  | "quarantine_too_large"
  | "storage"
  | "retention"
  | "missing_battle_id_key"
  | "missing_api_key"
  /** F2: a member list that is empty or under half the current members (FR-013). */
  | "implausible_member_list"
  /** F2: CR_CLAN_TAG is not set or not a tag. */
  | "missing_clan_tag"
  /** F3: the official blog page could not be read. */
  | "news_error"
  /** F3: the page has no post list: a consent or challenge page, or the list has moved. */
  | "not_blog_page"
  /** F3: the blog page has a post list, but no post in it passed validation. */
  | "no_headline"
  /** F4: under 90% of the top players' logs were read, or no player was ranked. */
  | "incomplete_sample";

/** What a failure report may carry: never a body, URL, key or tag (FR-013). */
export interface SyncErrorDetail {
  kind: SyncErrorKind;
  status?: number;
  endpoint?: Endpoint;
  issueCount?: number;
}

/** A failed run of any sync job, as reported to error tracking. Carries `detail` only. */
export class SyncError extends Error {
  constructor(readonly detail: SyncErrorDetail) {
    const parts = [
      detail.endpoint,
      detail.status,
      detail.issueCount && `${String(detail.issueCount)} issues`,
    ];
    super(
      `Sync failed: ${detail.kind}${parts.some(Boolean) ? ` (${parts.filter(Boolean).join(", ")})` : ""}`,
    );
    this.name = "SyncError";
  }
}

export type SyncEnv = Pick<
  Env,
  "DB" | "BATTLE_ID_KEY" | "CR_API_MODE" | "CR_API_BASE_URL" | "CR_API_KEY" | "CR_PLAYER_TAG"
>;

export interface BattleSyncDeps {
  /** Default: gameApiFromEnv(env). */
  api?: GameApiClient;
  /** Default: the current time. */
  now?: () => Date;
  /** Schemas replay validates with. Default: the current ones. Tests swap in a fixed schema. */
  schemas?: ReplaySchemas;
}

export interface RunSummary {
  outcome: "success" | "failed";
  battlesFetched: number | null;
  battlesNew: number | null;
  profileStored: boolean | null;
}

/** Everything one run needs, and what it has found so far. */
interface Run {
  db: D1Database;
  api: GameApiClient;
  key: CryptoKey;
  ownerTag: string;
  now: () => Date;
  summary: RunSummary;
  /** The first failure; later steps still run. */
  failure?: SyncErrorDetail;
}

function log(level: "log" | "warn", event: string, fields: Record<string, unknown>): void {
  console[level](JSON.stringify({ event, ...fields }));
}

function fail(run: Run, detail: SyncErrorDetail): void {
  run.failure ??= detail;
  run.summary.outcome = "failed";
}

/** Classifies an error from a fetch: HTTP errors keep their status, never their body. */
function apiFailure(err: unknown, endpoint: Endpoint): SyncErrorDetail {
  return err instanceof GameApiError
    ? { kind: "api_error", status: err.status, endpoint }
    : { kind: "api_error", endpoint };
}

/** Quarantines an invalid response and records the failure (FR-018). */
async function quarantineFailed(
  run: Run,
  endpoint: Endpoint,
  result: Extract<FetchResult<unknown>, { ok: false }>,
): Promise<void> {
  const q = await quarantine(run.db, {
    endpoint,
    tag: run.ownerTag,
    fetchedAt: result.fetchedAt,
    raw: result.raw,
    issues: result.issues,
  });
  const fields = { endpoint, sizeBytes: q.sizeBytes, issueCount: q.issueCount };
  if (q.status === "too_large") {
    log("warn", "battle_sync.quarantine_too_large", fields);
    fail(run, { kind: "quarantine_too_large", endpoint, issueCount: q.issueCount });
  } else {
    log("warn", "battle_sync.quarantined", fields);
    fail(run, { kind: "validation", endpoint, issueCount: q.issueCount });
  }
}

async function syncBattleLog(run: Run): Promise<void> {
  const endpoint = "battlelog";
  let result: Awaited<ReturnType<GameApiClient["fetchBattleLog"]>>;
  try {
    result = await run.api.fetchBattleLog(run.ownerTag);
  } catch (err) {
    fail(run, apiFailure(err, endpoint));
    return;
  }
  try {
    if (!result.ok) {
      await quarantineFailed(run, endpoint, result);
      return;
    }
    const ref = { endpoint, tag: run.ownerTag } as const;
    if (await isUnchanged(run.db, ref, result.raw)) {
      run.summary.battlesFetched = result.data.length;
      run.summary.battlesNew = 0;
      return;
    }
    // stored_at is the fetch time of the response a battle was first stored from, as in replay.
    const counts = await storeBattleLog(
      run.db,
      run.key,
      run.ownerTag,
      result.data,
      result.fetchedAt,
    );
    // Kept after the battles, so a failed store is retried from the next poll, not skipped.
    await keepRaw(run.db, { ...ref, fetchedAt: result.fetchedAt, raw: result.raw });
    run.summary.battlesFetched = counts.fetched;
    run.summary.battlesNew = counts.new;
    if (counts.fetched > 0 && counts.new === counts.fetched) {
      log("warn", "battle_sync.possible_gap", {
        battlesFetched: counts.fetched,
        battlesNew: counts.new,
      });
    }
  } catch {
    // The error may describe stored data; report the kind only.
    fail(run, { kind: "storage", endpoint });
  }
}

/**
 * The profile (FR-002, FR-008). A snapshot is appended on every successful fetch, so the history
 * has one per 30 minutes; an unchanged body is not kept again as raw.
 */
async function syncProfile(run: Run): Promise<void> {
  const endpoint = "player";
  run.summary.profileStored = false;
  let result: Awaited<ReturnType<GameApiClient["fetchPlayer"]>>;
  try {
    result = await run.api.fetchPlayer(run.ownerTag);
  } catch (err) {
    fail(run, apiFailure(err, endpoint));
    return;
  }
  try {
    if (!result.ok) {
      await quarantineFailed(run, endpoint, result);
      return;
    }
    await storeSnapshot(run.db, normaliseProfile(result.data, result.fetchedAt));
    await keepRaw(run.db, {
      endpoint,
      tag: run.ownerTag,
      fetchedAt: result.fetchedAt,
      raw: result.raw,
    });
    run.summary.profileStored = true;
  } catch {
    fail(run, { kind: "storage", endpoint });
  }
}

/** Requires the key and the API client before anything is written (lifecycle step 1). */
async function prepare(
  env: SyncEnv,
  deps: BattleSyncDeps,
): Promise<{ key: CryptoKey; api: GameApiClient } | SyncErrorDetail> {
  try {
    const key = await importBattleIdKey(env);
    const api = deps.api ?? gameApiFromEnv(env);
    return { key, api };
  } catch (err) {
    if (err instanceof MissingBattleIdKeyError) return { kind: "missing_battle_id_key" };
    if (err instanceof MissingApiKeyError) return { kind: "missing_api_key" };
    return { kind: "api_error" };
  }
}

/**
 * Runs one battle sync. Resolves with the summary on success; on any failure records it and
 * throws a SyncError (after storing whatever did validate).
 */
export async function runBattleSync(
  env: SyncEnv,
  message: BattleSyncMessage,
  deps: BattleSyncDeps = {},
): Promise<RunSummary> {
  const now = deps.now ?? (() => new Date());
  const started = now();
  const summary: RunSummary = {
    outcome: "success",
    battlesFetched: null,
    battlesNew: null,
    profileStored: null,
  };
  const finish = (detail?: SyncErrorDetail): RunSummary => {
    log(detail ? "warn" : "log", "battle_sync.run", {
      ...summary,
      durationMs: now().getTime() - started.getTime(),
    });
    if (detail) throw new SyncError(detail);
    return summary;
  };

  const ready = await prepare(env, deps);
  if ("kind" in ready) {
    summary.outcome = "failed";
    return finish(ready);
  }

  const db = env.DB;
  let runId: number;
  try {
    const row = await db
      .prepare(
        `INSERT INTO sync_run (kind, scheduled_time, started_at, outcome, include_profile)
         VALUES ('battle-sync', ?, ?, 'running', ?) RETURNING id`,
      )
      .bind(message.scheduledTime, started.toISOString(), message.includeProfile ? 1 : 0)
      .first<{ id: number }>();
    if (!row) throw new Error("no sync_run id");
    runId = row.id;
  } catch {
    summary.outcome = "failed";
    return finish({ kind: "storage" });
  }

  const run: Run = { db, ...ready, ownerTag: normaliseTag(env.CR_PLAYER_TAG), now, summary };
  // Each fetch independently: whatever validates is stored even if the other fails.
  await syncBattleLog(run);
  if (message.includeProfile) await syncProfile(run);

  // Retention runs once a day from the race-log job (F2 research.md R6), not here.

  // Replay (research.md R6): retry the oldest quarantined response with the current schema,
  // then re-parse raw responses kept by an older parser version.
  try {
    const replayDeps = { ...run, schemas: deps.schemas ?? {} };
    const quarantined = await replayQuarantine(db, replayDeps);
    if (quarantined?.replayed) {
      log("log", "battle_sync.replayed", {
        source: "quarantine",
        battlesNew: quarantined.battlesNew,
      });
    }
    const raw = await replayRaw(db, replayDeps);
    if (raw.replayed > 0) {
      log("log", "battle_sync.replayed", { source: "raw", battlesNew: raw.battlesNew });
    }
  } catch {
    fail(run, { kind: "storage" });
  }

  try {
    await db
      .prepare(
        `UPDATE sync_run SET outcome = ?, finished_at = ?, battles_fetched = ?, battles_new = ?,
           profile_stored = ?, error_cause = ? WHERE id = ?`,
      )
      .bind(
        summary.outcome,
        now().toISOString(),
        summary.battlesFetched,
        summary.battlesNew,
        summary.profileStored === null ? null : Number(summary.profileStored),
        run.failure ? JSON.stringify(run.failure) : null,
        runId,
      )
      .run();
  } catch {
    fail(run, { kind: "storage" });
  }
  return finish(run.failure);
}
