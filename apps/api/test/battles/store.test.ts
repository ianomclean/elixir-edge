import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { computeBattleId, importBattleIdKey } from "../../src/battles/battle-id";
import { normaliseBattle } from "../../src/battles/normalise";
import {
  identifyBattle,
  storeBattles,
  storeMemberBattleLog,
  type StoredBattle,
} from "../../src/battles/store";
import { BattleLogSchema } from "../../src/ingest/schemas";
import twoV2OpponentView from "../fixtures/battlelog-2v2-opponent-view.json";
import twoV2 from "../fixtures/battlelog-2v2.json";
import memberLogB from "../fixtures/battlelog-member-b.json";
import memberLog from "../fixtures/battlelog-member.json";
import ownerVsMember from "../fixtures/battlelog-owner-vs-member.json";
import overlapA from "../fixtures/battlelog-overlap-a.json";
import overlapB from "../fixtures/battlelog-overlap-b.json";

// Needs D1, so it runs in workerd only (vitest.mutation.config.ts leaves it out).
const OWNER = "#PQL00000";
const key = await importBattleIdKey(env);

async function rows(log: unknown, storedAt = "2026-12-10T12:15:00.000Z"): Promise<StoredBattle[]> {
  return Promise.all(
    BattleLogSchema.parse(log).map((b) => identifyBattle(key, normaliseBattle(b, OWNER), storedAt)),
  );
}

async function dump() {
  const battles = await env.DB.prepare("SELECT * FROM battle ORDER BY battle_id").all();
  const players = await env.DB.prepare(
    "SELECT * FROM battle_player ORDER BY battle_id, role, position",
  ).all();
  return { battles: battles.results, players: players.results };
}

const count = async (table: string) =>
  (await env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<{ n: number }>())?.n;

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM battle_player"),
    env.DB.prepare("DELETE FROM battle"),
  ]);
});

describe("identifyBattle", () => {
  it("adds the keyed battle ID and the stored time to the normalised rows", async () => {
    const [first] = await rows(overlapA);
    expect(first?.battle.battleId).toMatch(/^[0-9a-f]{64}$/);
    expect(first?.battle.storedAt).toBe("2026-12-10T12:15:00.000Z");
    expect(first?.players.every((p) => p.battleId === first.battle.battleId)).toBe(true);
  });
});

describe("storeBattles", () => {
  it("stores 25 battles from a log of 25 (US1 AS 1)", async () => {
    expect(await storeBattles(env.DB, await rows(overlapA))).toEqual({ fetched: 25, new: 25 });
    expect(await count("battle")).toBe(25);
    expect(await count("battle_player")).toBe(50);
  });

  it("stores nothing new from the same log again, and leaves rows unchanged (US1 AS 2)", async () => {
    await storeBattles(env.DB, await rows(overlapA));
    const before = await dump();
    const again = await rows(overlapA, "2026-12-10T12:30:00.000Z");
    expect(await storeBattles(env.DB, again)).toEqual({ fetched: 25, new: 0 });
    expect(await dump()).toEqual(before);
  });

  it("stores 30 distinct battles from two logs overlapping by 20 (US1 AS 3)", async () => {
    await storeBattles(env.DB, await rows(overlapA));
    expect(await storeBattles(env.DB, await rows(overlapB))).toEqual({ fetched: 25, new: 5 });
    expect(await count("battle")).toBe(30);
  });

  it("stores a 2v2 battle once from the owner's and the opponent's log (US1 AS 4)", async () => {
    const fromOwner = await rows(twoV2);
    const fromOpponent = await rows(twoV2OpponentView);
    expect(fromOpponent[0]?.battle.battleId).toBe(fromOwner[0]?.battle.battleId);
    expect(await storeBattles(env.DB, fromOwner)).toEqual({ fetched: 1, new: 1 });
    expect(await storeBattles(env.DB, fromOpponent)).toEqual({ fetched: 1, new: 0 });
    expect(await count("battle")).toBe(1);
    expect(await count("battle_player")).toBe(4);
  });

  it("does not duplicate a battle whose other tags were deleted, or restore them (US1 AS 10)", async () => {
    await storeBattles(env.DB, await rows(twoV2));
    await env.DB.prepare("UPDATE battle_player SET tag = NULL WHERE role != 'owner'").run();
    const before = await dump();
    expect(await storeBattles(env.DB, await rows(twoV2))).toEqual({ fetched: 1, new: 0 });
    expect(await dump()).toEqual(before);
    const tags = await env.DB.prepare("SELECT role, tag FROM battle_player ORDER BY role").all();
    expect(tags.results).toEqual([
      { role: "opponent", tag: null },
      { role: "opponent", tag: null },
      { role: "owner", tag: OWNER },
      { role: "teammate", tag: null },
    ]);
  });

  it("stores one copy when two runs store the same battles at once", async () => {
    const [a, b] = await Promise.all([
      storeBattles(env.DB, await rows(overlapA)),
      storeBattles(env.DB, await rows(overlapA)),
    ]);
    expect(a.new + b.new).toBe(25);
    expect(await count("battle")).toBe(25);
    expect(await count("battle_player")).toBe(50);
  });

  it("stores cards as validated JSON, and does nothing for an empty log", async () => {
    await storeBattles(env.DB, await rows(twoV2));
    const row = await env.DB.prepare("SELECT cards FROM battle_player WHERE role = 'owner'").first<{
      cards: string;
    }>();
    expect(JSON.parse(row?.cards ?? "[]")).toHaveLength(8);
    expect(await storeBattles(env.DB, [])).toEqual({ fetched: 0, new: 0 });
  });
});

describe("storeMemberBattleLog (F2 US4 AS 2, 3, 4; FR-011)", () => {
  const MATE_A = "#PQL00028";
  const MATE_B = "#PQL00029";
  const at = "2026-12-10T13:00:00.000Z";

  it("stores a battle between clanmates once, from either log, with F1's battle ID", async () => {
    const fromA = await storeMemberBattleLog(
      env.DB,
      key,
      OWNER,
      MATE_A,
      BattleLogSchema.parse(memberLog),
      at,
    );
    const fromB = await storeMemberBattleLog(
      env.DB,
      key,
      OWNER,
      MATE_B,
      BattleLogSchema.parse(memberLogB),
      at,
    );
    expect(fromA).toEqual({ fetched: 5, new: 5 });
    expect(fromB).toEqual({ fetched: 2, new: 1 });
    const [mates] = BattleLogSchema.parse(memberLogB);
    if (!mates) throw new Error("no fixture");
    const id = await computeBattleId(key, mates.battleTime, [MATE_A, MATE_B]);
    expect(await count("battle")).toBe(6);
    const stored = await env.DB.prepare(
      "SELECT role, tag FROM battle_player WHERE battle_id = ? ORDER BY role",
    )
      .bind(id)
      .all();
    expect(stored.results).toEqual([
      { role: "member", tag: MATE_A },
      { role: "opponent", tag: MATE_B },
    ]);
  });

  it("leaves a battle F1 already stored from the owner's log exactly as it was (US4 AS 3)", async () => {
    await storeBattles(env.DB, await rows(ownerVsMember, "2026-12-10T12:00:00.000Z"));
    const before = await dump();
    const result = await storeMemberBattleLog(
      env.DB,
      key,
      OWNER,
      MATE_A,
      BattleLogSchema.parse(memberLog),
      at,
    );
    expect(result.new).toBe(4);
    const after = await dump();
    const ownerBattle = before.battles[0] as { battle_id: string };
    expect(after.battles).toContainEqual(before.battles[0]);
    expect(after.players.filter((p) => p.battle_id === ownerBattle.battle_id)).toEqual(
      before.players,
    );
  });

  it("stores only FR-011's fields: no name and no clan (US4 AS 4)", async () => {
    await storeMemberBattleLog(env.DB, key, OWNER, MATE_A, BattleLogSchema.parse(memberLog), at);
    expect(JSON.stringify(await dump())).not.toMatch(/Test Player|Test Clan/);
  });
});
