import {
  createExecutionContext,
  createMessageBatch,
  createScheduledController,
  getQueueResult,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import type { Env, JobMessage } from "../src/env";

const handler: ExportedHandler<Env, JobMessage> = worker;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("scheduled", () => {
  it("only logs the tick", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const controller = createScheduledController({ cron: "*/15 * * * *", scheduledTime: 0 });
    await handler.scheduled?.(controller, env, createExecutionContext());
    expect(log).toHaveBeenCalledWith(expect.stringContaining('"event":"cron.tick"'));
  });
});

// Not a known job kind: the consumer must still acknowledge it.
const noop = { kind: "noop" } as unknown as JobMessage;

describe("queue", () => {
  it("acknowledges every message", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const batch = createMessageBatch<JobMessage>("elixir-edge-jobs", [
      { id: "a", timestamp: new Date(0), attempts: 1, body: noop },
      { id: "b", timestamp: new Date(0), attempts: 1, body: noop },
    ]);
    const ctx = createExecutionContext();
    await handler.queue?.(batch, env, ctx);
    const result = await getQueueResult(batch, ctx);
    expect(result.explicitAcks).toEqual(["a", "b"]);
  });
});
