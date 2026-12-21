import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { importBattleIdKey } from "../../src/battles/battle-id";
import { normaliseBattle } from "../../src/battles/normalise";
import { identifyBattle, storeBattles } from "../../src/battles/store";
import { runBattleSync, SyncError } from "../../src/ingest/battle-sync";
import { keepRaw, quarantine } from "../../src/ingest/raw-store";
import { runRetention } from "../../src/ingest/retention";
import { BattleLogSchema } from "../../src/ingest/schemas";
import twoV2 from "../fixtures/battlelog-2v2.json";
import overlapA from "../fixtures/battlelog-overlap-a.json?raw";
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

const NOW = new Date("2026-12-16T12:00:00.000Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const key = await importBattleIdKey(env);
const ref = { endpoint: "battlelog", tag: OWNER } as const;
const issues = [{ path: [0], code: "invalid_type" }];

/** Stores the 2v2 fixture battle with the given stored time, under a distinct battle time. */
async function storeTwoV2(storedAt: string, battleTime: string) {
  const [battle] = BattleLogSchema.parse(twoV2);
  if (!battle) throw new Error("no fixture");
  battle.battleTime = battleTime;
  const stored = await identifyBattle(key, normaliseBattle(battle, OWNER), storedAt);
  await storeBattles(env.DB, [stored]);
  return stored.battle.battleId;
}

async function snapshot(battleId: string) {
  const battle = await env.DB.prepare("SELECT * FROM battle WHERE battle_id = ?")
    .bind(battleId)
    .first();
  const players = await env.DB.prepare(
    "SELECT * FROM battle_player WHERE battle_id = ? ORDER BY role, position",
  )
    .bind(battleId)
    .all();
  return { battle, players: players.results };
}

beforeEach(async () => {
  await clearSyncTables();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("runRetention", () => {
  it("deletes raw and quarantined responses older than 30 days only (US4 AS 2, SC-005)", async () => {
    await keepRaw(env.DB, { ...ref, fetchedAt: daysAgo(31), raw: "[1]" });
    await keepRaw(env.DB, { ...ref, fetchedAt: daysAgo(29), raw: "[2]" });
    await quarantine(env.DB, { ...ref, fetchedAt: daysAgo(31), raw: "a", issues });
    await quarantine(env.DB, { ...ref, fetchedAt: daysAgo(29), raw: "b", issues });

    const result = await runRetention(env.DB, NOW);
    expect(result).toMatchObject({ raw: 1, quarantined: 1 });
    const kept = await env.DB.prepare("SELECT fetched_at FROM raw_response").all();
    expect(kept.results).toEqual([{ fetched_at: daysAgo(29) }]);
    expect(await count("quarantined_response", `fetched_at = '${daysAgo(29)}'`)).toBe(1);
    expect(await count("quarantined_response")).toBe(1);
  });

  it("keeps battles and snapshots built from deleted raw responses (FR-009)", async () => {
    const id = await storeTwoV2(daysAgo(31), "20261115T120000.000Z");
    await keepRaw(env.DB, { ...ref, fetchedAt: daysAgo(31), raw: "[1]" });
    await env.DB.prepare(
      `INSERT INTO profile_snapshot (player_tag, taken_at, trophies, best_trophies, current_deck, cards)
       VALUES (?, ?, 1, 1, '[]', '[]')`,
    )
      .bind(OWNER, daysAgo(31))
      .run();
    await runRetention(env.DB, NOW);
    expect(await count("raw_response")).toBe(0);
    expect(await count("battle", `battle_id = '${id}'`)).toBe(1);
    expect(await count("battle_player", `battle_id = '${id}'`)).toBe(4);
    expect(await count("profile_snapshot")).toBe(1);
  });

  it("removes other players' tags from battles stored over 90 days ago, and nothing else (US1 AS 9, SC-007)", async () => {
    const old = await storeTwoV2(daysAgo(91), "20260916T120000.000Z");
    const recent = await storeTwoV2(daysAgo(89), "20260918T120000.000Z");
    const oldBefore = await snapshot(old);
    const recentBefore = await snapshot(recent);

    const result = await runRetention(env.DB, NOW);
    expect(result.tagsRemoved).toBe(3);

    const oldAfter = await snapshot(old);
    expect(oldAfter.battle).toEqual(oldBefore.battle);
    expect(oldAfter.players.map((p) => [p.role, p.tag])).toEqual([
      ["opponent", null],
      ["opponent", null],
      ["owner", OWNER],
      ["teammate", null],
    ]);
    // Every column but the other players' tags is unchanged: cards, trophies, roles, positions.
    const withoutTag = (rows: Record<string, unknown>[]) =>
      rows.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => k !== "tag")));
    expect(withoutTag(oldAfter.players)).toEqual(withoutTag(oldBefore.players));
    expect(await snapshot(recent)).toEqual(recentBefore);
  });

  it("deletes sync_run rows older than 90 days", async () => {
    for (const days of [91, 89]) {
      await env.DB.prepare(
        `INSERT INTO sync_run (kind, scheduled_time, started_at, outcome, include_profile)
         VALUES ('battle-sync', ?, ?, 'success', 0)`,
      )
        .bind(daysAgo(days), daysAgo(days))
        .run();
    }
    expect((await runRetention(env.DB, NOW)).runs).toBe(1);
    expect((await syncRuns()).map((r) => r.started_at)).toEqual([daysAgo(89)]);
  });

  it("is idempotent", async () => {
    await storeTwoV2(daysAgo(91), "20260916T120000.000Z");
    await runRetention(env.DB, NOW);
    expect(await runRetention(env.DB, NOW)).toEqual({
      raw: 0,
      quarantined: 0,
      tagsRemoved: 0,
      runs: 0,
      membersDeleted: 0,
      battlesDeleted: 0,
      participantsDeleted: 0,
    });
  });
});

describe("runBattleSync runs retention", () => {
  it("after storing, using the run's clock", async () => {
    captureLogs();
    await keepRaw(env.DB, { ...ref, fetchedAt: daysAgo(31), raw: "[1]" });
    const { api } = fixtureApi({ battlelog: [overlapA] });
    await runBattleSync(syncEnv(), message(), { api, now: () => NOW });
    expect(await count("raw_response", `fetched_at = '${daysAgo(31)}'`)).toBe(0);
    expect(await count("raw_response")).toBe(1);
    expect(await count("battle")).toBe(25);
  });

  it("fails the run with cause retention when clean-up fails, after storing battles", async () => {
    captureLogs();
    const { api } = fixtureApi({ battlelog: [overlapA] });
    const err = await runBattleSync(syncEnv(), message(), {
      api,
      retention: () => Promise.reject(new Error("D1 error mentioning #PQL00000")),
    }).catch((e: unknown) => e);
    expect((err as SyncError).detail).toEqual({ kind: "retention" });
    expect(await count("battle")).toBe(25);
    expect((await syncRuns())[0]).toMatchObject({ outcome: "failed", battles_new: 25 });
  });
});
