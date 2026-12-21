import {
  createExecutionContext,
  createMessageBatch,
  createScheduledController,
  getQueueResult,
  waitOnExecutionContext,
} from "cloudflare:test";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env, JobMessage } from "../../src/env";
import worker from "../../src/index";
import invalidLog from "../fixtures/battlelog-invalid.json?raw";
import overlapA from "../fixtures/battlelog-overlap-a.json?raw";
import {
  API_KEY,
  captureLogs,
  clearSyncTables,
  HANG,
  isHang,
  message,
  SYNTHETIC_KEY,
  syncEnv,
  syncRuns,
  type Reply,
} from "../support/sync";

const handler: ExportedHandler<Env, JobMessage> = worker;
const HC_URL = "https://hc-ping.example.test/00000000-0000-0000-0000-000000000000";
const SENTRY_DSN = "https://publickey@o1.ingest.sentry.example.test/42";

interface Network {
  /** Paths of game API requests. */
  api: string[];
  /** Full URLs of Healthchecks pings. */
  pings: string[];
  /** Bodies of Sentry envelopes that carry an event. */
  sentryEvents: string[];
}

/**
 * One fetch for the whole file: the game API proxy answers from `battlelog` replies (live mode,
 * as in production), Healthchecks answers `pingStatus`, Sentry envelopes are recorded. Anything
 * else fails, so nothing reaches the real network. It stays installed for the whole file, so
 * Sentry's fetch instrumentation always wraps this router and never a spy from an earlier test.
 */
let current: { seen: Network; queue: Reply[]; pingStatus: number | "offline" } | undefined;
const realFetch = globalThis.fetch;

async function route(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (!current) throw new Error(`No network set up for ${url.hostname}`);
  const { seen, queue, pingStatus } = current;
  if (url.hostname === "proxy.royaleapi.dev") {
    seen.api.push(url.pathname);
    const reply = queue.length > 1 ? queue.shift() : queue[0];
    // A request that never answers, until the client's timeout aborts it.
    if (isHang(reply)) return new Promise<Response>(() => undefined);
    const { status, body } =
      typeof reply === "string" ? { status: 200, body: reply } : (reply ?? { status: 404 });
    return new Response(body ?? "", { status });
  }
  if (url.hostname === "hc-ping.example.test") {
    seen.pings.push(request.url);
    if (pingStatus === "offline") throw new Error("offline");
    return new Response("OK", { status: pingStatus });
  }
  if (url.hostname === "o1.ingest.sentry.example.test") {
    const body = await request.text();
    if (body.includes('"type":"event"')) seen.sentryEvents.push(body);
    return new Response("{}", { status: 200 });
  }
  throw new Error(`Unexpected request to ${url.hostname}`);
}

beforeAll(() => {
  globalThis.fetch = route;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});

function network(battlelog: Reply[], pingStatus: number | "offline" = 200): Network {
  const seen: Network = { api: [], pings: [], sentryEvents: [] };
  current = { seen, queue: [...battlelog], pingStatus };
  return seen;
}

/** Waits for Sentry's transport, which sends after the handler's context has settled. */
async function sentrySettled(seen: Network, expected: number): Promise<void> {
  vi.useRealTimers();
  if (expected > 0) {
    await vi.waitFor(() => {
      expect(seen.sentryEvents.length).toBeGreaterThanOrEqual(expected);
    });
  }
  await new Promise((resolve) => setTimeout(resolve, 200));
}

/** Runs one battle-sync message through the Worker's queue handler (with Sentry around it). */
async function deliver(env: Env, body: unknown = message()) {
  const batch = createMessageBatch<JobMessage>("elixir-edge-jobs", [
    { id: "m1", timestamp: new Date(0), attempts: 1, body: body as JobMessage },
  ]);
  const ctx = createExecutionContext();
  await handler.queue?.(batch, env, ctx);
  await waitOnExecutionContext(ctx);
  return getQueueResult(batch, ctx);
}

const jobEnv = (overrides: Parameters<typeof syncEnv>[0] = {}) =>
  syncEnv({ CR_API_MODE: "live", HC_BATTLE_SYNC_URL: HC_URL, SENTRY_DSN, ...overrides });

let logs: ReturnType<typeof captureLogs>;
beforeEach(async () => {
  await clearSyncTables();
  logs = captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  current = undefined;
});

describe("scheduled()", () => {
  it.each([
    ["2026-12-10T12:00:00.000Z", true],
    ["2026-12-10T12:15:00.000Z", false],
    ["2026-12-10T12:30:00.000Z", true],
    ["2026-12-10T12:45:00.000Z", false],
  ])("at %s sends one battle-sync message with includeProfile %s", async (time, includeProfile) => {
    // F2 adds its own messages on some ticks (specs/002-clan-river-race-sync research.md R1).
    const send = vi.fn(() => Promise.resolve());
    // Same SENTRY_DSN as the queue tests: Sentry keeps the first client it starts in an isolate.
    const env = { ...jobEnv(), JOBS: { send } as unknown as Queue<JobMessage> };
    const controller = createScheduledController({
      cron: "*/15 * * * *",
      scheduledTime: new Date(time).getTime(),
    });
    await handler.scheduled?.(controller, env, createExecutionContext());
    const battleSync = send.mock.calls.filter(
      (args: unknown[]) => (args[0] as JobMessage).kind === "battle-sync",
    );
    expect(battleSync).toEqual([[{ kind: "battle-sync", scheduledTime: time, includeProfile }]]);
  });
});

describe("queue(): battle-sync messages", () => {
  it("pings the check URL once on success, never /fail, and acks (US2 AS 1)", async () => {
    const seen = network([overlapA]);
    const result = await deliver(jobEnv());
    expect(result.explicitAcks).toEqual(["m1"]);
    expect(result.retryMessages).toEqual([]);
    expect(seen.api).toEqual(["/v1/players/%23PQL00000/battlelog"]);
    expect(seen.pings).toEqual([HC_URL]);
    await sentrySettled(seen, 0);
    expect(seen.sentryEvents).toEqual([]);
    expect((await syncRuns())[0]?.outcome).toBe("success");
  });

  it.each([
    ["403 (key or proxy IP problem)", [{ status: 403, body: '{"reason":"accessDenied"}' }]],
    ["429 with retries exhausted", [{ status: 429 }]],
    ["an invalid body", [invalidLog]],
    ["a request that never answers (#64)", [HANG]],
  ] as [string, Reply[]][])(
    "on %s: pings /fail once, no success ping, one scrubbed Sentry event (US2 AS 2, FR-013)",
    async (_case, replies) => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const seen = network(replies);
      const done = deliver(jobEnv());
      await vi.runAllTimersAsync();
      const result = await done;
      expect(result.explicitAcks).toEqual(["m1"]);
      expect(seen.pings).toEqual([`${HC_URL}/fail`]);
      await sentrySettled(seen, 1);
      expect(seen.sentryEvents).toHaveLength(1);
      const event = seen.sentryEvents.join("\n");
      expect(event).toContain("SyncError");
      for (const secret of [SYNTHETIC_KEY, API_KEY, HC_URL, "hc-ping.example.test"]) {
        expect(event).not.toContain(secret);
      }
      expect(event).not.toMatch(/Test Player|Test Clan|accessDenied|cards|battleTimeUtc/);
      expect((await syncRuns())[0]?.outcome).toBe("failed");
    },
  );

  it("on a missing BATTLE_ID_KEY: pings /fail and reports, with nothing written", async () => {
    const seen = network([overlapA]);
    await deliver(jobEnv({ BATTLE_ID_KEY: undefined }));
    expect(seen.api).toEqual([]);
    expect(seen.pings).toEqual([`${HC_URL}/fail`]);
    await sentrySettled(seen, 1);
    expect(seen.sentryEvents).toHaveLength(1);
    expect(seen.sentryEvents[0]).toContain("missing_battle_id_key");
    expect(seen.sentryEvents[0]).not.toContain(SYNTHETIC_KEY);
    expect(await syncRuns()).toEqual([]);
  });

  it("sends no signal without a check URL, and the run's outcome is the same (US2 AS 4)", async () => {
    let seen = network([overlapA]);
    await deliver(jobEnv({ HC_BATTLE_SYNC_URL: undefined }));
    expect(seen.pings).toEqual([]);
    seen = network([invalidLog]);
    await deliver(jobEnv({ HC_BATTLE_SYNC_URL: undefined }));
    expect(seen.pings).toEqual([]);
    expect((await syncRuns()).map((r) => r.outcome)).toEqual(["success", "failed"]);
  });

  it.each([500, "offline"] as const)(
    "a failed ping (%s) does not change the outcome",
    async (pingStatus) => {
      const seen = network([overlapA], pingStatus);
      const result = await deliver(jobEnv());
      expect(result.explicitAcks).toEqual(["m1"]);
      expect(seen.pings).toEqual([HC_URL]);
      await sentrySettled(seen, 0);
      expect(seen.sentryEvents).toEqual([]);
      expect((await syncRuns())[0]?.outcome).toBe("success");
    },
  );

  it("never logs a secret, the check URL or a player name", async () => {
    network([overlapA, invalidLog]);
    await deliver(jobEnv());
    await deliver(jobEnv());
    const text = logs.text();
    for (const secret of [SYNTHETIC_KEY, API_KEY, HC_URL]) expect(text).not.toContain(secret);
    expect(text).not.toMatch(/Test Player|#PQL/);
  });
});

describe("queue(): other messages", () => {
  it.each([
    [{ kind: "noop" }],
    [{ kind: "battle-sync" }],
    [{ kind: "battle-sync", scheduledTime: "not a time", includeProfile: true }],
    ["battle-sync"],
  ])("logs %j as unknown, acks it and runs nothing", async (body) => {
    const seen = network([overlapA]);
    const result = await deliver(jobEnv(), body);
    expect(result.explicitAcks).toEqual(["m1"]);
    expect(seen.api).toEqual([]);
    expect(seen.pings).toEqual([]);
    expect(logs.events()).toContainEqual(
      expect.objectContaining({ event: "queue.unknown_message", id: "m1" }),
    );
    expect(logs.text()).not.toContain("noop");
  });
});
