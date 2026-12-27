// The run lifecycle shared by F2 and F3 jobs (specs/002-clan-river-race-sync/contracts/sync-jobs.md):
// record the run in sync_run, run the job's steps, record the outcome and counts, log
// `<job>.run` and throw a SyncError carrying only the first failure's cause. Never logs a body,
// name, tag or secret.
import type { Env } from "../env";
import { SyncError, type SyncErrorDetail } from "./battle-sync";
import {
  gameApiFromEnv,
  GameApiError,
  MissingApiKeyError,
  normaliseTag,
  type FetchResult,
  type GameApiClient,
} from "./client";
import { quarantine, type Endpoint } from "./raw-store";

export type F2Env = Pick<
  Env,
  "DB" | "CR_API_MODE" | "CR_API_BASE_URL" | "CR_API_KEY" | "CR_CLAN_TAG" | "CR_PLAYER_TAG"
>;

export interface F2Deps {
  /** Default: gameApiFromEnv(env). */
  api?: GameApiClient;
  /** Default: the current time. */
  now?: () => Date;
}

/** The clan tag and API client every F2 job needs, or why a run can't start (lifecycle step 1). */
export function prepareF2(
  env: F2Env,
  deps: F2Deps,
): { clanTag: string; api: GameApiClient } | SyncErrorDetail {
  let clanTag: string;
  try {
    clanTag = normaliseTag(env.CR_CLAN_TAG);
  } catch {
    return { kind: "missing_clan_tag" };
  }
  const ready = prepareApi(env, deps);
  return "kind" in ready ? ready : { clanTag, ...ready };
}

/** The API client alone, for a job about no clan or player (F3's card list). */
export function prepareApi(
  env: Pick<Env, "CR_API_MODE" | "CR_API_BASE_URL" | "CR_API_KEY">,
  deps: F2Deps,
): { api: GameApiClient } | SyncErrorDetail {
  try {
    return { api: deps.api ?? gameApiFromEnv(env) };
  } catch (err) {
    return err instanceof MissingApiKeyError ? { kind: "missing_api_key" } : { kind: "api_error" };
  }
}

export type SyncKind =
  | "clan-sync"
  | "river-race-sync"
  | "race-log-sync"
  | "member-battle-sync"
  | "card-list-sync"
  | "clan-ranking-sync"
  | "news-sync"
  | "top-deck-sample"
  | "top-deck-batch"
  | "top-deck-finish";

/** Counts a run may record (FR-017); each maps to a nullable sync_run column. */
export interface RunCounts {
  membersListed?: number | null;
  membersJoined?: number | null;
  membersLeft?: number | null;
  battlesFetched?: number | null;
  battlesNew?: number | null;
}

export interface JobRun<S> {
  db: D1Database;
  now: () => Date;
  summary: S;
  /** The log event prefix, e.g. clan_sync. */
  job: string;
  /** Records a failure; the first one is reported, later steps still run. */
  fail: (detail: SyncErrorDetail) => void;
  log: (level: "log" | "warn", event: string, fields: Record<string, unknown>) => void;
}

export interface JobSpec<S> {
  kind: SyncKind;
  scheduledTime: string;
  now: () => Date;
  summary: S;
  /** A failure found before anything is written (lifecycle step 1). */
  prepareFailure?: SyncErrorDetail;
}

function logLine(level: "log" | "warn", event: string, fields: Record<string, unknown>): void {
  console[level](JSON.stringify({ event, ...fields }));
}

/**
 * Runs one F2 or F3 job. Resolves with the outcome and summary on success; on any failure records it
 * and throws a SyncError, after the steps have stored whatever validated.
 */
export async function runSyncJob<S extends RunCounts & Record<string, unknown>>(
  db: D1Database,
  spec: JobSpec<S>,
  body: (run: JobRun<S>) => Promise<void>,
): Promise<S & { outcome: "success" | "failed" }> {
  const job = spec.kind.replaceAll("-", "_");
  const started = spec.now();
  // Held in an object: steps record failures through closures.
  const state: { failure: SyncErrorDetail | undefined } = { failure: spec.prepareFailure };
  const current = () => state.failure;
  const finish = () => {
    const { failure } = state;
    const outcome = failure ? ("failed" as const) : ("success" as const);
    logLine(failure ? "warn" : "log", `${job}.run`, {
      outcome,
      ...spec.summary,
      durationMs: spec.now().getTime() - started.getTime(),
    });
    if (failure) throw new SyncError(failure);
    return { outcome, ...spec.summary };
  };
  if (state.failure) return finish();

  let runId: number;
  try {
    const row = await db
      .prepare(
        `INSERT INTO sync_run (kind, scheduled_time, started_at, outcome, include_profile)
         VALUES (?, ?, ?, 'running', 0) RETURNING id`,
      )
      .bind(spec.kind, spec.scheduledTime, started.toISOString())
      .first<{ id: number }>();
    if (!row) throw new Error("no sync_run id");
    runId = row.id;
  } catch {
    state.failure = { kind: "storage" };
    return finish();
  }

  const run: JobRun<S> = {
    db,
    now: spec.now,
    summary: spec.summary,
    job,
    fail: (detail) => {
      state.failure ??= detail;
    },
    log: logLine,
  };
  try {
    await body(run);
  } catch {
    // The error may describe stored data; report the kind only.
    run.fail({ kind: "storage" });
  }

  try {
    const c: RunCounts = spec.summary;
    // Read through a call: the steps above may have recorded a failure in their closures.
    const failure = current();
    await db
      .prepare(
        `UPDATE sync_run SET outcome = ?, finished_at = ?, error_cause = ?, members_listed = ?,
           members_joined = ?, members_left = ?, battles_fetched = ?, battles_new = ? WHERE id = ?`,
      )
      .bind(
        failure ? "failed" : "success",
        spec.now().toISOString(),
        failure ? JSON.stringify(failure) : null,
        c.membersListed ?? null,
        c.membersJoined ?? null,
        c.membersLeft ?? null,
        c.battlesFetched ?? null,
        c.battlesNew ?? null,
        runId,
      )
      .run();
  } catch {
    run.fail({ kind: "storage" });
  }
  return finish();
}

/** Classifies an error from a fetch: HTTP errors keep their status, never their body. */
export function apiFailure(err: unknown, endpoint: Endpoint): SyncErrorDetail {
  return err instanceof GameApiError
    ? { kind: "api_error", status: err.status, endpoint }
    : { kind: "api_error", endpoint };
}

/** Quarantines a response that failed validation and records the failure (FR-015). */
export async function quarantineFailed<S>(
  run: JobRun<S>,
  endpoint: Endpoint,
  tag: string,
  result: Extract<FetchResult<unknown>, { ok: false }>,
): Promise<void> {
  const q = await quarantine(run.db, {
    endpoint,
    tag,
    fetchedAt: result.fetchedAt,
    raw: result.raw,
    issues: result.issues,
  });
  const fields = { endpoint, sizeBytes: q.sizeBytes, issueCount: q.issueCount };
  if (q.status === "too_large") {
    run.log("warn", `${run.job}.quarantine_too_large`, fields);
    run.fail({ kind: "quarantine_too_large", endpoint, issueCount: q.issueCount });
  } else {
    run.log("warn", `${run.job}.quarantined`, fields);
    run.fail({ kind: "validation", endpoint, issueCount: q.issueCount });
  }
}

/**
 * One fetch of a run: returns the validated response, or null after recording why not. HTTP
 * errors keep their status only; an invalid response is quarantined (FR-015).
 */
export async function fetchStep<T, S>(
  run: JobRun<S>,
  endpoint: Endpoint,
  tag: string,
  call: () => Promise<FetchResult<T>>,
): Promise<Extract<FetchResult<T>, { ok: true }> | null> {
  let result: FetchResult<T>;
  try {
    result = await call();
  } catch (err) {
    run.fail(apiFailure(err, endpoint));
    return null;
  }
  if (result.ok) return result;
  await quarantineFailed(run, endpoint, tag, result);
  return null;
}
