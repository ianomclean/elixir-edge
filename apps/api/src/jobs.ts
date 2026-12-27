// Cron → queue → consumer (F1 research.md R1, F2 research.md R1–R3, contracts/sync-jobs.md). The
// cron plans each tick's jobs from a little stored state and enqueues them; the consumer runs each
// job inside its own health check, reports failures to Sentry and always acks (the next scheduled
// run is the retry).
import { captureException } from "@sentry/cloudflare";
import { z } from "zod";
import type { Env, JobMessage } from "./env";
import { runBattleSync } from "./ingest/battle-sync";
import { runCardListSync } from "./ingest/card-list-sync";
import { runClanRankingSync } from "./ingest/clan-ranking-sync";
import { runClanSync } from "./ingest/clan-sync";
import { normaliseTag } from "./ingest/client";
import { runMemberBattleSync } from "./ingest/member-battle-sync";
import { runNewsSync } from "./ingest/news-sync";
import { runRaceLogSync } from "./ingest/race-log-sync";
import { runRiverRaceSync } from "./ingest/river-race-sync";
import {
  runTopDeckBatch,
  runTopDeckFinish,
  runTopDeckSample,
  TOP_DECK_BATCH_SIZE,
} from "./ingest/top-deck-sample";
import { withHealthcheck, type Signals } from "./monitoring/healthchecks";
import { isWarPeriod } from "./today/war-day";

const ScheduledTime = z.iso.datetime();
const Tag = z.string().regex(/^#[0289PYLQGRJCUV]+$/);

/** Players per member-battle-sync message: one game API call each (FR-010, research.md R3). */
export const MEMBER_BATTLE_JOB_SIZE = 10;
/** Delay between member battle jobs, so each lands in its own consumer invocation. */
export const MEMBER_BATTLE_STAGGER_SECONDS = 120;

export const JobMessageSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("battle-sync"),
    scheduledTime: ScheduledTime,
    includeProfile: z.boolean(),
  }),
  z.strictObject({ kind: z.literal("river-race-sync"), scheduledTime: ScheduledTime }),
  z.strictObject({ kind: z.literal("clan-sync"), scheduledTime: ScheduledTime }),
  z.strictObject({ kind: z.literal("race-log-sync"), scheduledTime: ScheduledTime }),
  z.strictObject({
    kind: z.literal("member-battle-sync"),
    scheduledTime: ScheduledTime,
    tags: z.array(Tag).min(1).max(MEMBER_BATTLE_JOB_SIZE),
  }),
  z.strictObject({ kind: z.literal("clan-ranking-sync"), scheduledTime: ScheduledTime }),
  z.strictObject({ kind: z.literal("card-list-sync"), scheduledTime: ScheduledTime }),
  z.strictObject({ kind: z.literal("news-sync"), scheduledTime: ScheduledTime }),
  z.strictObject({ kind: z.literal("top-deck-sample"), scheduledTime: ScheduledTime }),
  z.strictObject({
    kind: z.literal("top-deck-batch"),
    scheduledTime: ScheduledTime,
    batch: z.int().min(1),
    tags: z.array(Tag).min(1).max(TOP_DECK_BATCH_SIZE),
  }),
  z.strictObject({
    kind: z.literal("top-deck-finish"),
    scheduledTime: ScheduledTime,
    batches: z.int().min(1),
    players: z.int().min(1),
  }),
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
  return isWarPeriod(latest.periodType);
}

/** Member battle logs are fetched every 2 hours: even UTC hours, minute 15. */
const needsMembers = (time: Date) => time.getUTCHours() % 2 === 0 && time.getUTCMinutes() === 15;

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
  // Once a day, after the weekly race ends (about 09:30-10:00 UTC on Mondays); runs retention.
  if (time.getUTCHours() === 11 && minute === 45) {
    jobs.push({ message: { kind: "race-log-sync", scheduledTime: iso } });
  }
  // F3 (specs/003-today-screen research.md R9). Minute 45 is just before midnight UK time.
  if (minute === 45) jobs.push({ message: { kind: "clan-ranking-sync", scheduledTime: iso } });
  // Odd hours, away from the member battle jobs.
  if (time.getUTCHours() === 5 && minute === 15) {
    jobs.push({ message: { kind: "card-list-sync", scheduledTime: iso } });
  }
  if (time.getUTCHours() % 6 === 3 && minute === 15) {
    jobs.push({ message: { kind: "news-sync", scheduledTime: iso } });
  }
  // F4 (specs/004-deck-doctor research.md R7): the run sends its own batches.
  if (time.getUTCHours() === 7 && minute === 15) {
    jobs.push({ message: { kind: "top-deck-sample", scheduledTime: iso } });
  }
  if (needsMembers(time)) {
    for (let i = 0; i * MEMBER_BATTLE_JOB_SIZE < state.members.length; i++) {
      const tags = state.members.slice(
        i * MEMBER_BATTLE_JOB_SIZE,
        (i + 1) * MEMBER_BATTLE_JOB_SIZE,
      );
      jobs.push({
        message: { kind: "member-battle-sync", scheduledTime: iso, tags },
        ...(i > 0 ? { delaySeconds: i * MEMBER_BATTLE_STAGGER_SECONDS } : {}),
      });
    }
  }
  return jobs;
}

/** Reads the scheduler's state. A failed read plans as with no state (the race as a war day). */
async function readScheduleState(env: Env, time: Date): Promise<ScheduleState> {
  try {
    const latestRace = await env.DB.prepare(
      `SELECT period_type AS periodType, taken_at AS takenAt FROM race_snapshot
       ORDER BY taken_at DESC LIMIT 1`,
    ).first<LatestRace>();
    if (!needsMembers(time)) return { latestRace, members: [] };
    const { results } = await env.DB.prepare(
      "SELECT tag FROM clan_member WHERE left_at IS NULL AND tag != ? ORDER BY tag",
    )
      .bind(normaliseTag(env.CR_PLAYER_TAG))
      .all<{ tag: string }>();
    return { latestRace, members: results.map((r) => r.tag) };
  } catch {
    console.warn(JSON.stringify({ event: "cron.state_unavailable" }));
    return { latestRace: null, members: [] };
  }
}

export async function scheduleJobs(controller: ScheduledController, env: Env): Promise<void> {
  const time = new Date(controller.scheduledTime);
  const jobs = planJobs(controller.scheduledTime, await readScheduleState(env, time));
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

/** Each kind's run and its health-check URL (F2 FR-016, F3 FR-019, F4 FR-022). */
function runner(
  message: JobMessage,
  env: Env,
): {
  url: string | undefined;
  run: () => Promise<unknown>;
  /** Default: both. */
  signals?: Signals;
} {
  switch (message.kind) {
    case "battle-sync":
      return { url: env.HC_BATTLE_SYNC_URL, run: () => runBattleSync(env, message) };
    case "card-list-sync":
      return { url: env.HC_CARD_LIST_SYNC_URL, run: () => runCardListSync(env, message) };
    case "clan-ranking-sync":
      return { url: env.HC_CLAN_RANKING_SYNC_URL, run: () => runClanRankingSync(env, message) };
    case "clan-sync":
      return { url: env.HC_CLAN_SYNC_URL, run: () => runClanSync(env, message) };
    case "member-battle-sync":
      return { url: env.HC_MEMBER_BATTLE_SYNC_URL, run: () => runMemberBattleSync(env, message) };
    case "news-sync":
      // Success only: the owner is alerted after 3 days without a headline (F3 FR-019).
      return {
        url: env.HC_NEWS_SYNC_URL,
        run: () => runNewsSync(env, message),
        signals: "success",
      };
    case "race-log-sync":
      return { url: env.HC_RACE_LOG_SYNC_URL, run: () => runRaceLogSync(env, message) };
    case "river-race-sync":
      return { url: env.HC_RIVER_RACE_SYNC_URL, run: () => runRiverRaceSync(env, message) };
    case "top-deck-sample":
      // Success is the finish's to report: it knows whether the sample is complete.
      return {
        url: env.HC_TOP_DECK_SAMPLE_URL,
        run: () => runTopDeckSample(env, message),
        signals: "failure",
      };
    case "top-deck-batch":
      return { url: undefined, run: () => runTopDeckBatch(env, message) };
    case "top-deck-finish":
      return { url: env.HC_TOP_DECK_SAMPLE_URL, run: () => runTopDeckFinish(env, message) };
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
    const { url, run, signals } = runner(parsed.data, env);
    try {
      await withHealthcheck(url, run, undefined, signals);
    } catch (err) {
      // A SyncError carries { kind, status?, endpoint?, issueCount? } only (FR-013, FR-016).
      captureException(err);
    }
    message.ack();
  }
}
