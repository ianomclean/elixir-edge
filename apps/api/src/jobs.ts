// Cron → queue → consumer (F1 research.md R1, F2 research.md R1–R3, contracts/sync-jobs.md). The
// cron plans each tick's jobs from a little stored state and enqueues them; the consumer runs each
// job inside its own health check, reports failures to Sentry and always acks (the next scheduled
// run is the retry).
import { captureException } from "@sentry/cloudflare";
import { z } from "zod";
import type { Env, JobMessage } from "./env";
import { runBattleSync } from "./ingest/battle-sync";
import { runClanSync } from "./ingest/clan-sync";
import { runRiverRaceSync } from "./ingest/river-race-sync";
import { withHealthcheck } from "./monitoring/healthchecks";

const ScheduledTime = z.iso.datetime();

export const JobMessageSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("battle-sync"),
    scheduledTime: ScheduledTime,
    includeProfile: z.boolean(),
  }),
  z.strictObject({ kind: z.literal("river-race-sync"), scheduledTime: ScheduledTime }),
  z.strictObject({ kind: z.literal("clan-sync"), scheduledTime: ScheduledTime }),
]);

/** The profile is fetched on every second run: at minutes 0 and 30 (UTC). */
export function battleSyncMessage(scheduledTime: number): JobMessage {
  const time = new Date(scheduledTime);
  return {
    kind: "battle-sync",
    scheduledTime: time.toISOString(),
    includeProfile: time.getUTCMinutes() % 30 === 0,
  };
}

const HOUR_MS = 3_600_000;

/** The latest stored race snapshot, as the scheduler sees it. */
export interface LatestRace {
  periodType: string;
  takenAt: string;
}

/** What the scheduler reads from D1 before planning a tick. */
export interface ScheduleState {
  latestRace: LatestRace | null;
  /** Current members' tags except the owner, ordered by tag (for member battle jobs). */
  members: string[];
}

export interface PlannedJob {
  message: JobMessage;
  /** Queue delivery delay, so staggered jobs land in separate consumer invocations. */
  delaySeconds?: number;
}

/**
 * Whether the river race is in a war day (FR-006, research.md R2): no snapshot from the last
 * 2 hours counts as one; training and none do not; any other period does.
 */
export function isWarDay(latest: LatestRace | null, now: Date): boolean {
  if (!latest || Date.parse(latest.takenAt) < now.getTime() - 2 * HOUR_MS) return true;
  return latest.periodType !== "training" && latest.periodType !== "none";
}

/** The jobs for one tick of the 15-minute cron (research.md R1). */
export function planJobs(scheduledTime: number, state: ScheduleState): PlannedJob[] {
  const time = new Date(scheduledTime);
  const iso = time.toISOString();
  const minute = time.getUTCMinutes();
  const jobs: PlannedJob[] = [{ message: battleSyncMessage(scheduledTime) }];
  if (minute % 30 === 0) jobs.push({ message: { kind: "clan-sync", scheduledTime: iso } });
  if (minute === 0 || isWarDay(state.latestRace, time)) {
    jobs.push({ message: { kind: "river-race-sync", scheduledTime: iso } });
  }
  return jobs;
}

/** Reads the scheduler's state. A failed read plans as with no state (the race as a war day). */
async function readScheduleState(env: Env): Promise<ScheduleState> {
  try {
    const latestRace = await env.DB.prepare(
      `SELECT period_type AS periodType, taken_at AS takenAt FROM race_snapshot
       ORDER BY taken_at DESC LIMIT 1`,
    ).first<LatestRace>();
    return { latestRace, members: [] };
  } catch {
    console.warn(JSON.stringify({ event: "cron.state_unavailable" }));
    return { latestRace: null, members: [] };
  }
}

export async function scheduleJobs(controller: ScheduledController, env: Env): Promise<void> {
  const jobs = planJobs(controller.scheduledTime, await readScheduleState(env));
  const counts: Record<string, number> = {};
  for (const { message } of jobs) counts[message.kind] = (counts[message.kind] ?? 0) + 1;
  console.log(
    JSON.stringify({
      event: "cron.tick",
      cron: controller.cron,
      scheduledTime: new Date(controller.scheduledTime).toISOString(),
      kinds: counts,
    }),
  );
  for (const { message, delaySeconds } of jobs) {
    await (delaySeconds ? env.JOBS.send(message, { delaySeconds }) : env.JOBS.send(message));
  }
}

/** Each kind's run and its health-check URL (FR-016). */
function runner(
  message: JobMessage,
  env: Env,
): { url: string | undefined; run: () => Promise<unknown> } {
  switch (message.kind) {
    case "battle-sync":
      return { url: env.HC_BATTLE_SYNC_URL, run: () => runBattleSync(env, message) };
    case "clan-sync":
      return { url: env.HC_CLAN_SYNC_URL, run: () => runClanSync(env, message) };
    case "river-race-sync":
      return { url: env.HC_RIVER_RACE_SYNC_URL, run: () => runRiverRaceSync(env, message) };
  }
}

export async function consumeJobs(batch: MessageBatch, env: Env): Promise<void> {
  for (const message of batch.messages) {
    const parsed = JobMessageSchema.safeParse(message.body);
    if (!parsed.success) {
      // Never log the body: it is unvalidated.
      console.warn(
        JSON.stringify({ event: "queue.unknown_message", queue: batch.queue, id: message.id }),
      );
      message.ack();
      continue;
    }
    const { url, run } = runner(parsed.data, env);
    try {
      await withHealthcheck(url, run);
    } catch (err) {
      // A SyncError carries { kind, status?, endpoint?, issueCount? } only (FR-013, FR-016).
      captureException(err);
    }
    message.ack();
  }
}
