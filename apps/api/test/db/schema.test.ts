import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

// The battle-sync tables (data-model.md), created by migrations/0001_battle_sync.sql.
const TABLES = [
  "battle",
  "battle_player",
  "profile_snapshot",
  "raw_response",
  "quarantined_response",
  "sync_run",
];

async function columns(table: string): Promise<string[]> {
  const { results } = await env.DB.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
  return results.map((r) => r.name);
}

async function indexes(table: string): Promise<string[]> {
  const { results } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL",
  )
    .bind(table)
    .all<{ name: string }>();
  return results.map((r) => r.name).sort();
}

let nextId = 0;
const newBattleId = () => (nextId++).toString(16).padStart(64, "a");
const T = "2026-12-10T12:00:00.000Z";

function insertBattle(
  overrides: Partial<Record<"mode_class" | "result", string>> = {},
  battleId = newBattleId(),
) {
  return env.DB.prepare(
    `INSERT INTO battle (battle_id, battle_time, stored_at, type, game_mode_id, game_mode_name,
       mode_class, owner_crowns, opponent_crowns, result)
     VALUES (?, ?, ?, 'PvP', 72000006, 'Ladder', ?, 1, 0, ?)`,
  )
    .bind(battleId, T, T, overrides.mode_class ?? "ladder_pol", overrides.result ?? "win")
    .run();
}

function insertPlayer(battleId: string, role: string) {
  return env.DB.prepare(
    `INSERT INTO battle_player (battle_id, role, position, tag, cards) VALUES (?, ?, 0, '#PQL00000', '[]')`,
  )
    .bind(battleId, role)
    .run();
}

function insertRun(outcome: string) {
  return env.DB.prepare(
    `INSERT INTO sync_run (kind, scheduled_time, started_at, outcome, include_profile)
     VALUES ('battle-sync', ?, ?, ?, 0)`,
  )
    .bind(T, T, outcome)
    .run();
}

describe("battle-sync schema", () => {
  it("creates every table after migrations", async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table'",
    ).all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual(expect.arrayContaining(TABLES));
  });

  it("has exactly the battle and battle_player columns of FR-007: no name or clan", async () => {
    expect(await columns("battle")).toEqual([
      "battle_id",
      "battle_time",
      "stored_at",
      "type",
      "game_mode_id",
      "game_mode_name",
      "mode_class",
      "owner_crowns",
      "opponent_crowns",
      "result",
    ]);
    const player = await columns("battle_player");
    expect(player).toEqual([
      "battle_id",
      "role",
      "position",
      "tag",
      "starting_trophies",
      "trophy_change",
      "cards",
    ]);
    expect(player.join(",")).not.toMatch(/name|clan/);
    expect((await columns("profile_snapshot")).join(",")).not.toMatch(/name|clan/);
  });

  it("creates the indexes data-model.md lists", async () => {
    expect(await indexes("battle")).toEqual(["battle_stored_at_idx", "battle_time_idx"]);
    // F2 adds battle_player_tag_idx (specs/002-clan-river-race-sync/data-model.md).
    expect(await indexes("battle_player")).toEqual([
      "battle_player_role_tag_idx",
      "battle_player_tag_idx",
    ]);
    expect(await indexes("profile_snapshot")).toEqual(["profile_snapshot_tag_taken_at_unique"]);
    expect(await indexes("raw_response")).toEqual(["raw_response_endpoint_tag_fetched_idx"]);
    expect(await indexes("quarantined_response")).toEqual([
      "quarantined_response_endpoint_sha_unique",
      "quarantined_response_fetched_idx",
    ]);
    expect(await indexes("sync_run")).toEqual(["sync_run_started_at_idx"]);
  });

  it("accepts a valid battle and player", async () => {
    const id = newBattleId();
    await insertBattle({}, id);
    await insertPlayer(id, "owner");
    await insertRun("running");
    const row = await env.DB.prepare("SELECT role FROM battle_player WHERE battle_id = ?")
      .bind(id)
      .first<{ role: string }>();
    expect(row?.role).toBe("owner");
  });

  it.each([
    ["battle.mode_class", () => insertBattle({ mode_class: "ranked" })],
    ["battle.result", () => insertBattle({ result: "tie" })],
    [
      "battle_player.role",
      async () => {
        const id = newBattleId();
        await insertBattle({}, id);
        await insertPlayer(id, "captain");
      },
    ],
    ["sync_run.outcome", () => insertRun("ok")],
  ])("CHECK on %s rejects an invalid value", async (_name, insert) => {
    await expect(insert()).rejects.toThrow(/CHECK constraint failed/);
  });

  it("CHECK on quarantined_response.status rejects an invalid value", async () => {
    const insert = env.DB.prepare(
      `INSERT INTO quarantined_response (endpoint, tag, fetched_at, size_bytes, sha256, issues, body, status)
       VALUES ('battlelog', '#PQL00000', ?, 1, 'x', '[]', x'00', 'done')`,
    )
      .bind(T)
      .run();
    await expect(insert).rejects.toThrow(/CHECK constraint failed/);
  });

  it("CHECK on quarantined_response.size_bytes rejects a body over 1 MB", async () => {
    const insert = env.DB.prepare(
      `INSERT INTO quarantined_response (endpoint, tag, fetched_at, size_bytes, sha256, issues, body, status)
       VALUES ('battlelog', '#PQL00000', ?, 1048577, 'x', '[]', x'00', 'pending')`,
    )
      .bind(T)
      .run();
    await expect(insert).rejects.toThrow(/CHECK constraint failed/);
  });
});
