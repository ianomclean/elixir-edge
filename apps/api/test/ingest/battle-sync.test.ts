import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runBattleSync, SyncError } from "../../src/ingest/battle-sync";
import invalidLog from "../fixtures/battlelog-invalid.json?raw";
import overlapA from "../fixtures/battlelog-overlap-a.json?raw";
import overlapB from "../fixtures/battlelog-overlap-b.json?raw";
import player from "../fixtures/player.json?raw";
import {
  API_KEY,
  captureLogs,
  clearSyncTables,
  count,
  fixtureApi,
  HANG,
  message,
  SYNTHETIC_KEY,
  syncEnv,
  syncRuns,
} from "../support/sync";

const NAMES = /Test Player|Test Clan/;
let logs: ReturnType<typeof captureLogs>;

beforeEach(async () => {
  await clearSyncTables();
  logs = captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const at = (iso: string) => () => new Date(iso);

async function dumpBattles() {
  const battles = await env.DB.prepare("SELECT * FROM battle ORDER BY battle_id").all();
  const players = await env.DB.prepare(
    "SELECT * FROM battle_player ORDER BY battle_id, role, position",
  ).all();
  return [battles.results, players.results];
}

describe("runBattleSync: battle log", () => {
  it("stores 25 battles, keeps the raw response and records a successful run (US1 AS 1, US4 AS 1)", async () => {
    const { api, calls } = fixtureApi({ battlelog: [overlapA] });
    const summary = await runBattleSync(syncEnv(), message(), {
      api,
      now: at("2026-12-10T12:15:03.000Z"),
    });
    expect(summary).toMatchObject({ outcome: "success", battlesFetched: 25, battlesNew: 25 });
    expect(calls).toEqual(["/v1/players/%23PQL00000/battlelog"]);
    expect(await count("battle")).toBe(25);
    expect(await count("raw_response", "endpoint = 'battlelog' AND tag = '#PQL00000'")).toBe(1);
    const [run] = await syncRuns();
    expect(run).toMatchObject({
      outcome: "success",
      battles_fetched: 25,
      battles_new: 25,
      include_profile: 0,
      error_cause: null,
      scheduled_time: "2026-12-10T12:15:00.000Z",
      started_at: "2026-12-10T12:15:03.000Z",
      finished_at: "2026-12-10T12:15:03.000Z",
    });
  });

  it("stores 30 distinct battles from overlapping logs, and counts new ones (US1 AS 3)", async () => {
    const { api } = fixtureApi({ battlelog: [overlapA, overlapB] });
    await runBattleSync(syncEnv(), message(), { api });
    await runBattleSync(syncEnv(), message(), { api });
    expect(await count("battle")).toBe(30);
    expect((await syncRuns()).map((r) => [r.battles_fetched, r.battles_new])).toEqual([
      [25, 25],
      [25, 5],
    ]);
  });

  it("warns of a possible gap only when every fetched battle is new (FR-014)", async () => {
    const { api } = fixtureApi({ battlelog: [overlapA, overlapB] });
    await runBattleSync(syncEnv(), message(), { api });
    await runBattleSync(syncEnv(), message(), { api });
    const gaps = logs.events().filter((e) => e.event === "battle_sync.possible_gap");
    expect(gaps).toEqual([
      { event: "battle_sync.possible_gap", battlesFetched: 25, battlesNew: 25 },
    ]);
    const runs = logs.events().filter((e) => e.event === "battle_sync.run");
    expect(runs).toHaveLength(2);
    expect(runs[1]).toMatchObject({ outcome: "success", battlesFetched: 25, battlesNew: 5 });
    expect(runs[1]).toHaveProperty("durationMs");
  });

  it("skips an unchanged log without storing its raw body again", async () => {
    const { api } = fixtureApi({ battlelog: [overlapA] });
    await runBattleSync(syncEnv(), message(), { api });
    const summary = await runBattleSync(syncEnv(), message(), { api });
    expect(summary).toMatchObject({ outcome: "success", battlesFetched: 25, battlesNew: 0 });
    expect(await count("raw_response")).toBe(1);
    expect(await count("battle")).toBe(25);
  });

  it("quarantines an invalid log, stores nothing from it and fails the run (US1 AS 5)", async () => {
    const { api } = fixtureApi({ battlelog: [overlapA, invalidLog] });
    await runBattleSync(syncEnv(), message(), { api });
    const before = await dumpBattles();

    const err = await runBattleSync(syncEnv(), message(), { api }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SyncError);
    expect((err as SyncError).detail).toEqual({
      kind: "validation",
      endpoint: "battlelog",
      issueCount: 1,
    });
    expect(await dumpBattles()).toEqual(before);
    expect(await count("quarantined_response", "status = 'pending'")).toBe(1);
    expect(await count("raw_response")).toBe(1);
    const run = (await syncRuns())[1];
    expect(run).toMatchObject({ outcome: "failed", battles_fetched: null, battles_new: null });
    expect(JSON.parse(run?.error_cause ?? "")).toEqual({
      kind: "validation",
      endpoint: "battlelog",
      issueCount: 1,
    });
    expect(logs.events()).toContainEqual({
      event: "battle_sync.quarantined",
      endpoint: "battlelog",
      sizeBytes: new TextEncoder().encode(invalidLog).byteLength,
      issueCount: 1,
    });
  });

  it("refuses a body over 1 MB as an API error, keeping and quarantining nothing (U3)", async () => {
    const huge = JSON.stringify([{ filler: "x".repeat(1_048_576) }]);
    const { api } = fixtureApi({ battlelog: [huge], player: [huge] });
    const err = await runBattleSync(syncEnv(), message(true), { api }).catch((e: unknown) => e);
    expect((err as SyncError).detail).toEqual({ kind: "api_error", endpoint: "battlelog" });
    expect((err as Error).message).not.toContain("xxxx");
    expect(await count("battle")).toBe(0);
    expect(await count("raw_response")).toBe(0);
    expect(await count("quarantined_response")).toBe(0);
    expect(await count("profile_snapshot")).toBe(0);
    expect((await syncRuns())[0]).toMatchObject({ outcome: "failed" });
  });

  it("fails with the HTTP status on an API error", async () => {
    const { api } = fixtureApi({ battlelog: [{ status: 503 }] });
    const err = await runBattleSync(syncEnv(), message(), { api }).catch((e: unknown) => e);
    expect((err as SyncError).detail).toEqual({
      kind: "api_error",
      status: 503,
      endpoint: "battlelog",
    });
    expect((await syncRuns())[0]?.outcome).toBe("failed");
  });

  it("fails before any write or API call without BATTLE_ID_KEY", async () => {
    const { api, calls } = fixtureApi({ battlelog: [overlapA] });
    for (const key of [undefined, ""]) {
      const err = await runBattleSync(syncEnv({ BATTLE_ID_KEY: key }), message(), { api }).catch(
        (e: unknown) => e,
      );
      expect((err as SyncError).detail).toEqual({ kind: "missing_battle_id_key" });
    }
    expect(calls).toEqual([]);
    for (const table of ["sync_run", "battle", "raw_response", "quarantined_response"]) {
      expect(await count(table)).toBe(0);
    }
  });

  it("fails before any write in live mode without CR_API_KEY", async () => {
    const err = await runBattleSync(
      syncEnv({ CR_API_MODE: "live", CR_API_KEY: undefined }),
      message(),
    ).catch((e: unknown) => e);
    expect((err as SyncError).detail).toEqual({ kind: "missing_api_key" });
    expect(await count("sync_run")).toBe(0);
  });

  it("never logs or throws the battle ID key, the API key or a player name (US1 AS 12, FR-013)", async () => {
    const errors: unknown[] = [];
    const { api } = fixtureApi({
      battlelog: [overlapA, overlapB, invalidLog, { status: 403, body: "Test Player 001" }],
    });
    for (let i = 0; i < 4; i++) {
      await runBattleSync(syncEnv(), message(), { api }).catch((e: unknown) => errors.push(e));
    }
    await runBattleSync(syncEnv({ BATTLE_ID_KEY: undefined }), message(), { api }).catch(
      (e: unknown) => errors.push(e),
    );
    expect(errors).toHaveLength(3);
    const thrown = errors
      .map((e) => `${String(e)} ${JSON.stringify(e)} ${JSON.stringify((e as SyncError).detail)}`)
      .join("\n");
    for (const text of [logs.text(), thrown, JSON.stringify(await syncRuns())]) {
      expect(text).not.toContain(SYNTHETIC_KEY);
      expect(text).not.toContain(API_KEY);
      expect(text).not.toMatch(NAMES);
      expect(text).not.toMatch(/#PQL/);
    }
    expect(logs.text().length).toBeGreaterThan(0);
  });
});

describe("runBattleSync: profile (includeProfile)", () => {
  it("makes one API call without the profile and two with it (FR-002)", async () => {
    const { api, calls } = fixtureApi({ battlelog: [overlapA], player: [player] });
    await runBattleSync(syncEnv(), message(false), { api });
    expect(calls).toEqual(["/v1/players/%23PQL00000/battlelog"]);
    expect(await count("profile_snapshot")).toBe(0);

    const summary = await runBattleSync(syncEnv(), message(true), { api });
    expect(calls.slice(1)).toEqual([
      "/v1/players/%23PQL00000/battlelog",
      "/v1/players/%23PQL00000",
    ]);
    expect(summary).toMatchObject({ outcome: "success", profileStored: true });
    // taken_at is the profile response's fetch time, as kept with its raw body.
    expect(
      await count(
        "profile_snapshot",
        "taken_at = (SELECT fetched_at FROM raw_response WHERE endpoint = 'player')",
      ),
    ).toBe(1);
    expect((await syncRuns()).map((r) => [r.include_profile, r.profile_stored])).toEqual([
      [0, null],
      [1, 1],
    ]);
  });

  it("appends a snapshot every run, even when the profile is unchanged, keeping its raw body once", async () => {
    const { api } = fixtureApi({ battlelog: [overlapA], player: [player] });
    await runBattleSync(syncEnv(), message(true), { api });
    await new Promise((resolve) => setTimeout(resolve, 5)); // a later fetch time
    await runBattleSync(syncEnv(), message(true), { api });
    expect(await count("profile_snapshot")).toBe(2);
    expect(await count("raw_response", "endpoint = 'player'")).toBe(1);
  });

  it("stores the profile when the battle log fails, and fails the run", async () => {
    const { api } = fixtureApi({ battlelog: [{ status: 500 }], player: [player] });
    const err = await runBattleSync(syncEnv(), message(true), { api }).catch((e: unknown) => e);
    expect((err as SyncError).detail).toEqual({
      kind: "api_error",
      status: 500,
      endpoint: "battlelog",
    });
    expect(await count("profile_snapshot")).toBe(1);
    expect((await syncRuns())[0]).toMatchObject({ outcome: "failed", profile_stored: 1 });
  });

  it("records a battle log that never answers as a failed run with api_error (#64)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const { api } = fixtureApi({ battlelog: [HANG], player: [player] });
      const outcome = runBattleSync(syncEnv(), message(true), { api }).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(10_000);
      const err = await outcome;
      expect(err).toBeInstanceOf(SyncError);
      expect((err as SyncError).detail).toEqual({ kind: "api_error", endpoint: "battlelog" });
      const [run] = await syncRuns();
      expect(run).toMatchObject({ outcome: "failed", profile_stored: 1 });
      expect(JSON.parse(run?.error_cause ?? "null")).toEqual({
        kind: "api_error",
        endpoint: "battlelog",
      });
      expect(run?.finished_at).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("stores the battles when the profile is invalid, quarantines the profile and fails the run", async () => {
    const invalidProfile = JSON.stringify({ ...JSON.parse(player), trophies: "many" });
    const { api } = fixtureApi({ battlelog: [overlapA], player: [invalidProfile] });
    const err = await runBattleSync(syncEnv(), message(true), { api }).catch((e: unknown) => e);
    expect((err as SyncError).detail).toEqual({
      kind: "validation",
      endpoint: "player",
      issueCount: 1,
    });
    expect(await count("battle")).toBe(25);
    expect(await count("profile_snapshot")).toBe(0);
    expect(await count("quarantined_response", "endpoint = 'player'")).toBe(1);
    expect((await syncRuns())[0]).toMatchObject({
      outcome: "failed",
      battles_new: 25,
      profile_stored: 0,
    });
  });

  it("fails with the profile's HTTP status when only the profile fetch fails", async () => {
    const { api } = fixtureApi({ battlelog: [overlapA], player: [{ status: 404 }] });
    const err = await runBattleSync(syncEnv(), message(true), { api }).catch((e: unknown) => e);
    expect((err as SyncError).detail).toEqual({
      kind: "api_error",
      status: 404,
      endpoint: "player",
    });
    expect(await count("battle")).toBe(25);
  });
});
