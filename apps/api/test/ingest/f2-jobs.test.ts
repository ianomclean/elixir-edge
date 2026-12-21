import {
  createExecutionContext,
  createMessageBatch,
  getQueueResult,
  waitOnExecutionContext,
} from "cloudflare:test";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env, JobMessage } from "../../src/env";
import worker from "../../src/index";
import clanText from "../fixtures/clan.json?raw";
import colosseumText from "../fixtures/currentriverrace.json?raw";
import memberLog from "../fixtures/battlelog-member.json?raw";
import membersText from "../fixtures/members.json?raw";
import raceLogText from "../fixtures/riverracelog.json?raw";
import { CLAN_TAG, clearF2Tables } from "../support/f2";
import { API_KEY, captureLogs, clearSyncTables, HANG, syncEnv, type Reply } from "../support/sync";

type Answer = Exclude<Reply, typeof HANG>;

// The queue consumer runs each F2 job inside its own health check (FR-016, research.md R10).
const handler: ExportedHandler<Env, JobMessage> = worker;
const SENTRY_DSN = "https://publickey@o1.ingest.sentry.example.test/42";
const HC = {
  HC_BATTLE_SYNC_URL: "https://hc-ping.example.test/battle",
  HC_CLAN_SYNC_URL: "https://hc-ping.example.test/clan",
  HC_RIVER_RACE_SYNC_URL: "https://hc-ping.example.test/race",
  HC_RACE_LOG_SYNC_URL: "https://hc-ping.example.test/race-log",
  HC_MEMBER_BATTLE_SYNC_URL: "https://hc-ping.example.test/members",
};

interface Network {
  api: string[];
  pings: string[];
  sentryEvents: string[];
}
let current: { seen: Network; routes: [RegExp, Answer][] } | undefined;
const realFetch = globalThis.fetch;

async function route(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (!current) throw new Error(`No network set up for ${url.hostname}`);
  if (url.hostname === "proxy.royaleapi.dev") {
    const path = decodeURIComponent(url.pathname);
    current.seen.api.push(path);
    const reply = current.routes.find(([pattern]) => pattern.test(path))?.[1];
    const { status, body } =
      typeof reply === "string" ? { status: 200, body: reply } : (reply ?? { status: 404 });
    return new Response(body ?? "", { status });
  }
  if (url.hostname === "hc-ping.example.test") {
    current.seen.pings.push(request.url);
    return new Response("OK");
  }
  if (url.hostname === "o1.ingest.sentry.example.test") {
    const body = await request.text();
    if (body.includes('"type":"event"')) current.seen.sentryEvents.push(body);
    return new Response("{}");
  }
  throw new Error(`Unexpected request to ${url.hostname}`);
}

beforeAll(() => {
  globalThis.fetch = route;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});

function network(routes: [RegExp, Answer][]): Network {
  const seen: Network = { api: [], pings: [], sentryEvents: [] };
  current = { seen, routes };
  return seen;
}

const jobEnv = () => syncEnv({ CR_API_MODE: "live", CR_CLAN_TAG: CLAN_TAG, SENTRY_DSN, ...HC });

async function deliver(body: unknown, env: Env = jobEnv()) {
  const batch = createMessageBatch<JobMessage>("elixir-edge-jobs", [
    { id: "m1", timestamp: new Date(0), attempts: 1, body: body as JobMessage },
  ]);
  const ctx = createExecutionContext();
  await handler.queue?.(batch, env, ctx);
  await waitOnExecutionContext(ctx);
  return getQueueResult(batch, ctx);
}

async function sentrySettled(seen: Network, expected: number): Promise<void> {
  if (expected > 0) {
    await vi.waitFor(() => {
      expect(seen.sentryEvents.length).toBeGreaterThanOrEqual(expected);
    });
  }
  await new Promise((resolve) => setTimeout(resolve, 200));
}

const scheduledTime = "2026-12-10T12:15:00.000Z";
let logs: ReturnType<typeof captureLogs>;
beforeEach(async () => {
  await clearSyncTables();
  await clearF2Tables();
  logs = captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
  current = undefined;
});

describe("queue(): river-race-sync", () => {
  const body = { kind: "river-race-sync", scheduledTime };

  it("runs the job, pings its own check and acks (FR-016)", async () => {
    const seen = network([[/currentriverrace$/, colosseumText]]);
    const result = await deliver(body);
    expect(result.explicitAcks).toEqual(["m1"]);
    expect(seen.api).toEqual([`/v1/clans/${CLAN_TAG}/currentriverrace`]);
    expect(seen.pings).toEqual([HC.HC_RIVER_RACE_SYNC_URL]);
    await sentrySettled(seen, 0);
    expect(seen.sentryEvents).toEqual([]);
  });

  it("on failure pings /fail of its own check and reports one scrubbed event", async () => {
    const seen = network([[/currentriverrace$/, { status: 403, body: "Test Clan 01" }]]);
    await deliver(body);
    expect(seen.pings).toEqual([`${HC.HC_RIVER_RACE_SYNC_URL}/fail`]);
    await sentrySettled(seen, 1);
    const event = seen.sentryEvents.join("\n");
    expect(event).toContain("SyncError");
    expect(event).not.toMatch(/Test Clan|PQL|hc-ping|race-log/);
    expect(event).not.toContain(API_KEY);
  });

  it("rejects a river-race-sync message with extra fields as unknown", async () => {
    const seen = network([[/currentriverrace$/, colosseumText]]);
    await deliver({ ...body, tags: ["#PQL00028"] });
    expect(seen.api).toEqual([]);
    expect(logs.events()).toContainEqual(
      expect.objectContaining({ event: "queue.unknown_message" }),
    );
  });
});

describe("queue(): clan-sync", () => {
  it("runs the job inside the existing clan-sync check (FR-016)", async () => {
    const seen = network([
      [/\/members$/, membersText],
      [/\/clans\/[^/]+$/, clanText],
    ]);
    await deliver({ kind: "clan-sync", scheduledTime });
    expect(seen.api).toEqual([`/v1/clans/${CLAN_TAG}`, `/v1/clans/${CLAN_TAG}/members`]);
    expect(seen.pings).toEqual([HC.HC_CLAN_SYNC_URL]);
  });

  it("pings /fail of the clan-sync check when a fetch fails", async () => {
    const seen = network([[/\/clans\//, { status: 500 }]]);
    await deliver({ kind: "clan-sync", scheduledTime });
    expect(seen.pings).toEqual([`${HC.HC_CLAN_SYNC_URL}/fail`]);
    await sentrySettled(seen, 1);
  });
});

describe("queue(): member-battle-sync", () => {
  it("runs each job inside the member-battle check (FR-016)", async () => {
    const seen = network([[/\/players\/#PQL00028\/battlelog$/, memberLog]]);
    await deliver({ kind: "member-battle-sync", scheduledTime, tags: ["#PQL00028"] });
    expect(seen.api).toEqual(["/v1/players/#PQL00028/battlelog"]);
    expect(seen.pings).toEqual([HC.HC_MEMBER_BATTLE_SYNC_URL]);
  });

  it("pings /fail when a player's log fails", async () => {
    const seen = network([[/battlelog$/, { status: 500 }]]);
    await deliver({ kind: "member-battle-sync", scheduledTime, tags: ["#PQL00028"] });
    expect(seen.pings).toEqual([`${HC.HC_MEMBER_BATTLE_SYNC_URL}/fail`]);
    await sentrySettled(seen, 1);
    expect(seen.sentryEvents.join("\n")).not.toMatch(/PQL/);
  });
});

describe("queue(): race-log-sync", () => {
  it("runs the job inside the race-log check (FR-016)", async () => {
    const seen = network([[/riverracelog$/, raceLogText]]);
    await deliver({ kind: "race-log-sync", scheduledTime });
    expect(seen.api).toEqual([`/v1/clans/${CLAN_TAG}/riverracelog`]);
    expect(seen.pings).toEqual([HC.HC_RACE_LOG_SYNC_URL]);
  });
});
