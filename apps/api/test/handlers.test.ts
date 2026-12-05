import {
  createExecutionContext,
  createMessageBatch,
  createScheduledController,
  getQueueResult,
} from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import type { JobMessage } from "../src/env";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("scheduled", () => {
  it("only logs the tick", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    worker.scheduled(createScheduledController({ cron: "*/15 * * * *", scheduledTime: 0 }));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('"event":"cron.tick"'));
  });
});

describe("queue", () => {
  it("acknowledges every message", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const batch = createMessageBatch<JobMessage>("elixir-edge-jobs", [
      { id: "a", timestamp: new Date(0), attempts: 1, body: { kind: "noop" } },
      { id: "b", timestamp: new Date(0), attempts: 1, body: { kind: "noop" } },
    ]);
    const ctx = createExecutionContext();
    worker.queue(batch);
    const result = await getQueueResult(batch, ctx);
    expect(result.explicitAcks).toEqual(["a", "b"]);
  });
});
