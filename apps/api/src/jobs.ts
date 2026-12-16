// Cron → queue → consumer (research.md R1, contracts/battle-sync-job.md). The cron only enqueues;
// the consumer runs the job, signals Healthchecks, reports failures to Sentry and always acks
// (the next tick, at most 15 minutes later, is the retry).
import { captureException } from "@sentry/cloudflare";
import { z } from "zod";
import type { Env, JobMessage } from "./env";
import { runBattleSync } from "./ingest/battle-sync";
import { withHealthcheck } from "./monitoring/healthchecks";

export const JobMessageSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("battle-sync"),
    scheduledTime: z.iso.datetime(),
    includeProfile: z.boolean(),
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

export async function scheduleJobs(controller: ScheduledController, env: Env): Promise<void> {
  const message = battleSyncMessage(controller.scheduledTime);
  console.log(
    JSON.stringify({
      event: "cron.tick",
      cron: controller.cron,
      scheduledTime: message.scheduledTime,
    }),
  );
  await env.JOBS.send(message);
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
    try {
      await withHealthcheck(env.HC_BATTLE_SYNC_URL, () => runBattleSync(env, parsed.data));
    } catch (err) {
      // A SyncError carries { kind, status?, endpoint?, issueCount? } only (FR-013).
      captureException(err);
    }
    message.ack();
  }
}
