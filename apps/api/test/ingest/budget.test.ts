import { createMessageBatch, createScheduledController } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JobMessage } from "../../src/env";
import { runBattleSync } from "../../src/ingest/battle-sync";
import { consumeJobs, planJobs, scheduleJobs } from "../../src/jobs";
import { memberTag } from "../support/f2";
import overlapA from "../fixtures/battlelog-overlap-a.json?raw";
import player from "../fixtures/player.json?raw";
import { captureLogs, clearSyncTables, count, fixtureApi, message, syncEnv } from "../support/sync";

// Free-tier budget guard (SC-006, research.md R8): what one run may cost, and what that adds up to
// per day at this cadence. Each must stay under 50% of the Workers/D1/Queues free daily limit.
const RUNS_PER_DAY = 96; // every 15 minutes
const PROFILE_RUNS_PER_DAY = 48; // minutes 0 and 30
const FREE = { queueOps: 10_000, d1RowsWritten: 100_000, subrequestsPerRun: 50 };

beforeEach(async () => {
  await clearSyncTables();
  captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("one run", () => {
  it("makes at most 2 game API calls: 1 without the profile, 2 with it", async () => {
    const { api, calls } = fixtureApi({ battlelog: [overlapA], player: [player] });
    await runBattleSync(syncEnv(), message(false), { api });
    expect(calls).toHaveLength(1);
    await runBattleSync(syncEnv(), message(true), { api });
    expect(calls).toHaveLength(3);
  });

  it("makes at most 1 Healthchecks request, and at most 3 subrequests in all", async () => {
    const hosts: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = new URL(new Request(input, init).url);
      hosts.push(url.hostname);
      if (url.hostname === "proxy.royaleapi.dev") {
        return Promise.resolve(
          new Response(url.pathname.endsWith("/battlelog") ? overlapA : player),
        );
      }
      return Promise.resolve(new Response("OK"));
    });
    const env = syncEnv({ CR_API_MODE: "live", HC_BATTLE_SYNC_URL: "https://hc.example.test/x" });
    const batch = createMessageBatch<JobMessage>("elixir-edge-jobs", [
      { id: "m1", timestamp: new Date(0), attempts: 1, body: message(true) },
    ]);
    await consumeJobs(batch, env);
    expect(hosts.filter((h) => h === "hc.example.test")).toHaveLength(1);
    expect(hosts.filter((h) => h === "proxy.royaleapi.dev")).toHaveLength(2);
    expect(hosts.length).toBeLessThanOrEqual(3);
    expect(hosts.length).toBeLessThan(FREE.subrequestsPerRun / 2);
  });

  it("writes at most 25 battles, 100 players, 1 raw response and 1 sync_run for 25 new battles", async () => {
    const { api } = fixtureApi({ battlelog: [overlapA] });
    await runBattleSync(syncEnv(), message(false), { api });
    expect(await count("battle")).toBeLessThanOrEqual(25);
    expect(await count("battle_player")).toBeLessThanOrEqual(100);
    expect(await count("raw_response")).toBeLessThanOrEqual(1);
    expect(await count("sync_run")).toBe(1);
    expect(await count("battle")).toBe(25);
  });
});

describe("one cron tick", () => {
  it("sends exactly one battle-sync message (F2's messages are budgeted below)", async () => {
    const send = vi.fn<(message: JobMessage) => Promise<void>>(() => Promise.resolve());
    const env = { ...syncEnv(), JOBS: { send } as unknown as Queue<JobMessage> };
    await scheduleJobs(createScheduledController({ cron: "*/15 * * * *", scheduledTime: 0 }), env);
    expect(send.mock.calls.filter(([m]) => m.kind === "battle-sync")).toHaveLength(1);
  });
});

describe("per day, under 50% of each free limit", () => {
  it("adds up as research.md R8 says", () => {
    const apiCalls = RUNS_PER_DAY + PROFILE_RUNS_PER_DAY;
    expect(apiCalls).toBe(144);
    // Each message: one write, one read, one delete.
    expect(RUNS_PER_DAY * 3).toBeLessThan(FREE.queueOps / 2);
    // Worst case: every run stores 25 new 2v2 battles, both raw bodies and a snapshot.
    const rowsPerRun = 25 + 100 + 2 + 1 + 1;
    expect(RUNS_PER_DAY * rowsPerRun).toBeLessThan(FREE.d1RowsWritten / 2);
  });
});

// F2 (specs/002-clan-river-race-sync research.md R3, R11; SC-006).
describe("F2: a day of ticks for a 50-member clan", () => {
  const members = Array.from({ length: 49 }, (_, n) => memberTag(n));
  const day = Array.from({ length: 96 }, (_, i) => Date.UTC(2026, 11, 10) + i * 15 * 60_000);
  // Worst case: every tick is a war day, so the race is fetched every 15 minutes.
  // F3's jobs are budgeted below.
  const F3 = ["clan-ranking-sync", "card-list-sync", "news-sync"];
  const jobs = day
    .flatMap((t) => planJobs(t, { latestRace: null, members }))
    .filter((j) => !F3.includes(j.message.kind));
  const byKind = (kind: string) => jobs.filter((j) => j.message.kind === kind);

  it("plans about 300 messages, about 900 queue operations (9% of 10,000)", () => {
    expect(byKind("battle-sync")).toHaveLength(96);
    expect(byKind("clan-sync")).toHaveLength(48);
    expect(byKind("river-race-sync")).toHaveLength(96);
    expect(byKind("race-log-sync")).toHaveLength(1);
    expect(byKind("member-battle-sync")).toHaveLength(12 * 5);
    expect(jobs.length).toBe(96 + 48 + 96 + 1 + 60);
    expect(jobs.length * 3).toBeLessThan(10_000 * 0.5);
  });

  it("makes under 1,000 game API calls a day with F1", () => {
    const calls =
      RUNS_PER_DAY +
      PROFILE_RUNS_PER_DAY +
      byKind("clan-sync").length * 2 +
      byKind("river-race-sync").length +
      byKind("race-log-sync").length +
      byKind("member-battle-sync").reduce(
        (n, j) => n + (j.message.kind === "member-battle-sync" ? j.message.tags.length : 0),
        0,
      );
    expect(calls).toBeLessThan(1000);
  });

  it("never puts more than 10 API calls in one invocation: member jobs are 2 minutes apart", () => {
    for (const tick of day) {
      const memberJobs = planJobs(tick, { latestRace: null, members }).filter(
        (j) => j.message.kind === "member-battle-sync",
      );
      const delays = memberJobs.map((j) => j.delaySeconds ?? 0);
      expect(new Set(delays).size).toBe(delays.length);
      for (let i = 1; i < delays.length; i++) {
        expect((delays[i] ?? 0) - (delays[i - 1] ?? 0)).toBeGreaterThanOrEqual(120);
      }
      for (const j of memberJobs) {
        if (j.message.kind === "member-battle-sync") {
          expect(j.message.tags.length).toBeLessThanOrEqual(10);
        }
      }
    }
  });
});
