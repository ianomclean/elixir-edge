import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { importBattleIdKey } from "../../src/battles/battle-id";
import { runBattleSync } from "../../src/ingest/battle-sync";
import { gunzip, quarantine, sha256Hex } from "../../src/ingest/raw-store";
import { replayQuarantine } from "../../src/ingest/replay";
import { BattleLogSchema } from "../../src/ingest/schemas";
import invalidLog from "../fixtures/battlelog-invalid.json?raw";
import overlapA from "../fixtures/battlelog-overlap-a.json?raw";
import {
  captureLogs,
  clearSyncTables,
  count,
  fixtureApi,
  message,
  OWNER,
  syncEnv,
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
