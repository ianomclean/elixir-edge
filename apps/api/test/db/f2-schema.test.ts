import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import migration from "../../migrations/0002_clan_river_race_sync.sql?raw";

// The F2 tables and the F1 changes (specs/002-clan-river-race-sync/data-model.md), created by
// migrations/0002_clan_river_race_sync.sql.
const T = "2026-12-10T12:00:00.000Z";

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

const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

describe("F2 schema", () => {
  it("has exactly the columns data-model.md lists", async () => {
    expect(await columns("clan_snapshot")).toEqual([
      "id",
      "clan_tag",
      "taken_at",
      "name",
      "clan_score",
      "clan_war_trophies",
      "member_count",
    ]);
    expect(await columns("clan_member")).toEqual(["tag", "name", "first_seen_at", "left_at"]);
    expect(await columns("member_snapshot")).toEqual([
      "id",
      "tag",
      "taken_at",
      "role",
      "trophies",
      "donations",
      "last_seen",
    ]);
    expect(await columns("race_snapshot")).toEqual([
      "id",
      "clan_tag",
      "taken_at",
      "period_type",
      "period_index",
    ]);
    expect(await columns("race_clan")).toEqual([
      "snapshot_id",
      "clan_tag",
      "name",
      "fame",
      "decks_used_today",
      "finish_time",
    ]);
    expect(await columns("race_participant")).toEqual([
      "snapshot_id",
      "tag",
      "fame",
      "decks_used_today",
      "decks_used",
    ]);
    expect(await columns("finished_race")).toEqual([
      "id",
      "season_id",
      "section_index",
      "finished_at",
      "trophy_change",
    ]);
    expect(await columns("finished_race_clan")).toEqual([
      "race_id",
      "rank",
      "clan_tag",
      "name",
      "fame",
    ]);
  });

  it("stores a player name only in clan_member (FR-004)", async () => {
    for (const table of ["member_snapshot", "race_participant", "battle_player"]) {
      expect((await columns(table)).join(",")).not.toMatch(/name/);
    }
  });

  it("creates the indexes data-model.md lists", async () => {
    expect(await indexes("clan_snapshot")).toEqual(["clan_snapshot_tag_taken_at_unique"]);
    expect(await indexes("clan_member")).toEqual(["clan_member_left_at_idx"]);
    expect(await indexes("member_snapshot")).toEqual(["member_snapshot_tag_taken_at_unique"]);
    expect(await indexes("race_snapshot")).toEqual([
      "race_snapshot_tag_taken_at_unique",
      "race_snapshot_taken_at_idx",
    ]);
    expect(await indexes("race_participant")).toEqual(["race_participant_tag_idx"]);
    expect(await indexes("finished_race")).toEqual(["finished_race_season_section_unique"]);
    expect(await indexes("battle_player")).toEqual([
      "battle_player_role_tag_idx",
      "battle_player_tag_idx",
    ]);
  });

  it("adds the member counts to sync_run", async () => {
    expect(await columns("sync_run")).toEqual(
      expect.arrayContaining(["members_listed", "members_joined", "members_left"]),
    );
  });

  it("accepts the member role and the new raw endpoints", async () => {
    const id = "f2".padEnd(64, "0");
    await run(
      `INSERT INTO battle (battle_id, battle_time, stored_at, type, game_mode_id, game_mode_name,
         mode_class, owner_crowns, opponent_crowns, result)
       VALUES (?, ?, ?, 'PvP', 1, 'Ladder', 'other', 1, 0, 'win')`,
      id,
      T,
      T,
    );
    await run(
      `INSERT INTO battle_player (battle_id, role, position, tag, cards)
       VALUES (?, 'member', 0, '#PQL00028', '[]')`,
      id,
    );
    for (const endpoint of ["clan", "members", "currentriverrace", "riverracelog"]) {
      await run(
        `INSERT INTO raw_response (endpoint, tag, fetched_at, sha256, body, parser_version)
         VALUES (?, '#PQL00002', ?, 'x', x'00', 1)`,
        endpoint,
        T,
      );
      await run(
        `INSERT INTO quarantined_response (endpoint, tag, fetched_at, size_bytes, sha256, issues, body, status)
         VALUES (?, '#PQL00002', ?, 1, ?, '[]', x'00', 'pending')`,
        endpoint,
        T,
        endpoint,
      );
    }
  });

  it.each([
    [
      "raw_response.endpoint",
      `INSERT INTO raw_response (endpoint, tag, fetched_at, sha256, body, parser_version)
       VALUES ('clans', '#PQL00002', '${T}', 'x', x'00', 1)`,
    ],
    [
      "quarantined_response.endpoint",
      `INSERT INTO quarantined_response (endpoint, tag, fetched_at, size_bytes, sha256, issues, body, status)
       VALUES ('race', '#PQL00002', '${T}', 1, 'y', '[]', x'00', 'pending')`,
    ],
  ])("CHECK on %s still rejects an unknown value", async (_name, sql) => {
    await expect(run(sql)).rejects.toThrow(/CHECK constraint failed/);
  });

  it("keeps member and race rows unique on their natural keys", async () => {
    const snapshot = `INSERT INTO member_snapshot (tag, taken_at, role, trophies, donations, last_seen)
       VALUES ('#PQL00028', ?, 'member', 1, 0, ?)`;
    await run(snapshot, T, T);
    await expect(run(snapshot, T, T)).rejects.toThrow(/UNIQUE/);
    const race = `INSERT INTO finished_race (season_id, section_index, finished_at, trophy_change)
       VALUES (130, 1, ?, 20)`;
    await run(race, T);
    await expect(run(race, T)).rejects.toThrow(/UNIQUE/);
  });

  it("copies every existing row when it rebuilds an F1 table", () => {
    for (const table of ["battle_player", "raw_response", "quarantined_response"]) {
      expect(migration).toMatch(
        new RegExp(`INSERT INTO \`__new_${table}\`\\([^)]*\\) SELECT [^;]* FROM \`${table}\`;`),
      );
    }
    // D1 runs a migration in a transaction, where foreign_keys can't be switched off.
    expect(migration).not.toMatch(/PRAGMA foreign_keys/);
  });
});
