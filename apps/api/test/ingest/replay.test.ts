import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { importBattleIdKey } from "../../src/battles/battle-id";
import { runBattleSync } from "../../src/ingest/battle-sync";
import { gunzip, PARSER_VERSION, quarantine, sha256Hex } from "../../src/ingest/raw-store";
import { replayQuarantine, replayRaw } from "../../src/ingest/replay";
import { BattleLogSchema, PlayerSchema } from "../../src/ingest/schemas";
import invalidLog from "../fixtures/battlelog-invalid.json?raw";
import overlapA from "../fixtures/battlelog-overlap-a.json?raw";
import overlapB from "../fixtures/battlelog-overlap-b.json?raw";
import player from "../fixtures/player.json?raw";
import {
  captureLogs,
  clearSyncTables,
  count,
  fixtureApi,
  message,
  OWNER,
  syncEnv,
  syncRuns,
} from "../support/sync";

const key = await importBattleIdKey(env);
const NOW = new Date("2026-12-10T13:00:00.000Z");
const FETCHED = "2026-12-10T12:00:00.000Z";

/** The "fixed" schema: an upstream rename of battleTime to battleTimeUtc is mapped back. */
const FixedBattleLogSchema = z.preprocess(
  (value) =>
    Array.isArray(value)
      ? value.map((b: Record<string, unknown>) =>
          "battleTimeUtc" in b ? { ...b, battleTime: b.battleTimeUtc } : b,
        )
      : value,
  BattleLogSchema,
);

const deps = (fixed = true) => ({
  key,
  ownerTag: OWNER,
  now: () => NOW,
  schemas: fixed ? { battlelog: FixedBattleLogSchema } : {},
});

async function quarantineInvalid(raw = invalidLog, fetchedAt = FETCHED) {
  await quarantine(env.DB, {
    endpoint: "battlelog",
    tag: OWNER,
    fetchedAt,
    raw,
    issues: [{ path: [2, "battleTime"], code: "invalid_type" }],
  });
}

beforeEach(async () => {
  await clearSyncTables();
  captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("replayQuarantine", () => {
  it("does nothing when nothing is pending", async () => {
    expect(await replayQuarantine(env.DB, deps())).toBeNull();
  });

  it("stores a quarantined log's battles once each after a schema fix (US1 AS 6, FR-010)", async () => {
    await quarantineInvalid();
    const result = await replayQuarantine(env.DB, deps());
    expect(result).toEqual({
      source: "quarantine",
      endpoint: "battlelog",
      replayed: true,
      battlesNew: 3,
    });
    // These three battles are in no current fixture log: they had left the 25-battle window.
    expect(await count("battle")).toBe(3);
    const row = await env.DB.prepare(
      "SELECT status, replayed_at FROM quarantined_response",
    ).first();
    expect(row).toEqual({ status: "replayed", replayed_at: NOW.toISOString() });

    expect(await replayQuarantine(env.DB, deps())).toBeNull();
    expect(await count("battle")).toBe(3);
  });

  it("copies the replayed body to raw_response with its original fetch time", async () => {
    await quarantineInvalid();
    await replayQuarantine(env.DB, deps());
    const raw = await env.DB.prepare(
      "SELECT endpoint, tag, fetched_at, sha256, body FROM raw_response",
    ).first<{
      endpoint: string;
      tag: string;
      fetched_at: string;
      sha256: string;
      body: number[];
    }>();
    expect(raw).toMatchObject({ endpoint: "battlelog", tag: OWNER, fetched_at: FETCHED });
    expect(raw?.sha256).toBe(await sha256Hex(invalidLog));
    expect(await gunzip(raw?.body ?? [])).toBe(invalidLog);
  });

  it("leaves a response that is still invalid pending", async () => {
    await quarantineInvalid();
    const result = await replayQuarantine(env.DB, deps(false));
    expect(result).toEqual({
      source: "quarantine",
      endpoint: "battlelog",
      replayed: false,
      battlesNew: 0,
    });
    expect(await count("quarantined_response", "status = 'pending'")).toBe(1);
    expect(await count("battle")).toBe(0);
    expect(await count("raw_response")).toBe(0);
  });

  it("replays one response per run, oldest first", async () => {
    await quarantineInvalid(invalidLog, "2026-12-10T12:30:00.000Z");
    await quarantineInvalid(`${invalidLog} `, "2026-12-10T12:00:00.000Z");
    await replayQuarantine(env.DB, deps());
    const rows = await env.DB.prepare(
      "SELECT fetched_at, status FROM quarantined_response ORDER BY fetched_at",
    ).all();
    expect(rows.results).toEqual([
      { fetched_at: "2026-12-10T12:00:00.000Z", status: "replayed" },
      { fetched_at: "2026-12-10T12:30:00.000Z", status: "pending" },
    ]);
  });
});

describe("runBattleSync replays the quarantine", () => {
  it("after retention, logging battle_sync.replayed", async () => {
    const logs = captureLogs();
    const { api } = fixtureApi({ battlelog: [invalidLog, overlapA] });
    await runBattleSync(syncEnv(), message(), { api }).catch(() => undefined);
    expect(await count("quarantined_response", "status = 'pending'")).toBe(1);

    await runBattleSync(syncEnv(), message(), {
      api,
      schemas: { battlelog: FixedBattleLogSchema },
    });
    expect(await count("battle")).toBe(28);
    expect(await count("quarantined_response", "status = 'replayed'")).toBe(1);
    expect(logs.events()).toContainEqual({
      event: "battle_sync.replayed",
      source: "quarantine",
      battlesNew: 3,
    });
  });
});

async function dumpStored() {
  const battles = await env.DB.prepare("SELECT * FROM battle ORDER BY battle_id").all();
  const players = await env.DB.prepare(
    "SELECT * FROM battle_player ORDER BY battle_id, role, position",
  ).all();
  const snapshots = await env.DB.prepare("SELECT * FROM profile_snapshot ORDER BY id").all();
  return { battles: battles.results, players: players.results, snapshots: snapshots.results };
}

const versions = async () =>
  (
    await env.DB.prepare("SELECT endpoint, parser_version FROM raw_response ORDER BY id").all<{
      endpoint: string;
      parser_version: number;
    }>()
  ).results;

/** Two runs with the profile: two battle-log raw rows and one profile raw row. */
async function syncTwice() {
  const { api } = fixtureApi({ battlelog: [overlapA, overlapB], player: [player] });
  await runBattleSync(syncEnv(), message(true), { api });
  await runBattleSync(syncEnv(), message(false), { api });
}

describe("replayRaw (US4)", () => {
  it("finds the raw response a run stored from, with its fetch time (US4 AS 1)", async () => {
    await syncTwice();
    const rows = await env.DB.prepare(
      "SELECT endpoint, tag, fetched_at FROM raw_response ORDER BY id",
    ).all<{ endpoint: string; tag: string; fetched_at: string }>();
    expect(rows.results.map((r) => r.endpoint)).toEqual(["battlelog", "player", "battlelog"]);
    for (const r of rows.results) {
      expect(r.tag).toBe(OWNER);
      expect(r.fetched_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    }
  });

  it("does nothing while every raw response has the current parser version", async () => {
    await syncTwice();
    expect(await replayRaw(env.DB, deps())).toEqual({ source: "raw", replayed: 0, battlesNew: 0 });
    expect((await versions()).every((v) => v.parser_version === PARSER_VERSION)).toBe(true);
  });

  it("after a version bump, re-parses up to 2 per run without duplicates, stamping the version (US4 AS 3, FR-010)", async () => {
    await syncTwice();
    const before = await dumpStored();
    const bumped = { ...deps(), parserVersion: PARSER_VERSION + 1 };

    expect(await replayRaw(env.DB, bumped)).toEqual({ source: "raw", replayed: 2, battlesNew: 0 });
    expect((await versions()).map((v) => v.parser_version)).toEqual([2, 2, 1]);
    expect(await replayRaw(env.DB, bumped)).toEqual({ source: "raw", replayed: 1, battlesNew: 0 });
    expect(await replayRaw(env.DB, bumped)).toEqual({ source: "raw", replayed: 0, battlesNew: 0 });
    expect(await dumpStored()).toEqual(before);
  });

  it("rebuilds deleted battles and snapshots to the same rows (FR-010)", async () => {
    await syncTwice();
    const before = await dumpStored();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM battle_player"),
      env.DB.prepare("DELETE FROM battle"),
      env.DB.prepare("DELETE FROM profile_snapshot"),
    ]);
    const bumped = { ...deps(), parserVersion: PARSER_VERSION + 1 };
    const first = await replayRaw(env.DB, bumped);
    const second = await replayRaw(env.DB, bumped);
    expect(first.battlesNew + second.battlesNew).toBe(30);
    const after = await dumpStored();
    expect(after.battles).toEqual(before.battles);
    expect(after.players).toEqual(before.players);
    // Snapshot ids are new; every other column is the same.
    const withoutId = (rows: Record<string, unknown>[]) =>
      rows.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => k !== "id")));
    expect(withoutId(after.snapshots)).toEqual(withoutId(before.snapshots));
  });

  it("runs from runBattleSync after the quarantine retry", async () => {
    const logs = captureLogs();
    await syncTwice();
    await env.DB.prepare("UPDATE raw_response SET parser_version = 0").run();
    const { api } = fixtureApi({ battlelog: [overlapB] });
    await runBattleSync(syncEnv(), message(), { api });
    expect((await versions()).map((v) => v.parser_version)).toEqual([1, 1, 0]);
    expect(logs.events()).toContainEqual({
      event: "battle_sync.replayed",
      source: "raw",
      battlesNew: 0,
    });
    expect((await syncRuns()).at(-1)?.outcome).toBe("success");
  });
});

describe("replayQuarantine: profiles", () => {
  it("stores a quarantined profile as a snapshot taken at its fetch time, once", async () => {
    const renamed = JSON.stringify({
      ...JSON.parse(player),
      trophiesNow: 14000,
      trophies: undefined,
    });
    await quarantine(env.DB, {
      endpoint: "player",
      tag: OWNER,
      fetchedAt: FETCHED,
      raw: renamed,
      issues: [{ path: ["trophies"], code: "invalid_type" }],
    });
    const FixedPlayer = z.preprocess(
      (v) => ({
        ...(v as Record<string, unknown>),
        trophies: (v as { trophiesNow: number }).trophiesNow,
      }),
      PlayerSchema,
    );
    const result = await replayQuarantine(env.DB, { ...deps(), schemas: { player: FixedPlayer } });
    expect(result).toMatchObject({ endpoint: "player", replayed: true, battlesNew: 0 });
    expect(await count("profile_snapshot", `taken_at = '${FETCHED}' AND trophies = 14000`)).toBe(1);
    expect(await replayQuarantine(env.DB, deps())).toBeNull();
  });
});
