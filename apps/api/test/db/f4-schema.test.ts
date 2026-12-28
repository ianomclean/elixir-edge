import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import migration from "../../migrations/0004_deck_doctor.sql?raw";
import { ENDPOINTS } from "../../src/db/schema";

// The F4 tables and changes (specs/004-deck-doctor/data-model.md), created by
// migrations/0004_deck_doctor.sql.
const T = "2026-12-10T07:15:00.000Z";

async function columns(table: string): Promise<string[]> {
  const { results } = await env.DB.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
  return results.map((r) => r.name);
}

const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

const SAMPLE = "INSERT INTO top_deck_sample (sampled_at, batch, players_read) VALUES (?, ?, ?)";
const WIN_CONDITION = `INSERT INTO top_deck_win_condition
  (sampled_at, batch, card_id, decks, average_elixir) VALUES (?, ?, 26000021, ?, ?)`;

beforeEach(async () => {
  for (const table of ["top_deck_sample", "top_deck_win_condition", "card"]) {
    await run(`DELETE FROM ${table}`);
  }
});

describe("F4 schema", () => {
  it("has exactly the columns data-model.md lists, with no player's data (FR-025, SC-007)", async () => {
    expect(await columns("top_deck_sample")).toEqual(["sampled_at", "batch", "players_read"]);
    expect(await columns("top_deck_win_condition")).toEqual([
      "sampled_at",
      "batch",
      "card_id",
      "decks",
      "average_elixir",
    ]);
    // F4b adds the picture addresses (f4b-schema.test.ts).
    expect((await columns("card")).slice(0, 3)).toEqual(["id", "name", "elixir_cost"]);
  });

  it("holds one row per batch, and per win condition in it", async () => {
    await run(SAMPLE, T, 0, 0);
    await run(SAMPLE, T, 1, 10);
    await expect(run(SAMPLE, T, 1, 9)).rejects.toThrow(/UNIQUE/);
    await run(WIN_CONDITION, T, 1, 1, 0.5);
    await expect(run(WIN_CONDITION, T, 1, 2, 3)).rejects.toThrow(/UNIQUE/);
  });

  it("refuses impossible counts", async () => {
    await expect(run(SAMPLE, T, -1, 1)).rejects.toThrow(/CHECK/);
    await expect(run(SAMPLE, T, 1, -1)).rejects.toThrow(/CHECK/);
    await expect(run(WIN_CONDITION, T, -1, 1, 3)).rejects.toThrow(/CHECK/);
    await expect(run(WIN_CONDITION, T, 1, 0, 3)).rejects.toThrow(/CHECK/);
    await expect(run(WIN_CONDITION, T, 1, 1, 0)).rejects.toThrow(/CHECK/);
  });

  it("allows a card with no elixir cost, or a cost of 0, but not below (FR-017)", async () => {
    const insert = "INSERT INTO card (id, name, elixir_cost) VALUES (?, 'Test', ?)";
    await run(insert, 1, null);
    await run(insert, 2, 0);
    await expect(run(insert, 3, -1)).rejects.toThrow(/CHECK/);
  });

  it("names the sample's raw responses apart from the battle logs that are stored (FR-020)", () => {
    expect(ENDPOINTS).toEqual(expect.arrayContaining(["battlelog", "polplayers", "toplog"]));
  });

  it("keeps every row: raw tables copied, card only added to", async () => {
    for (const table of ["raw_response", "quarantined_response"]) {
      const listed = (await columns(table)).map((c) => `"${c}"`).join(", ");
      expect(migration).toContain(
        `INSERT INTO \`__new_${table}\`(${listed}) SELECT ${listed} FROM \`${table}\`;`,
      );
    }
    expect(migration).toContain("ALTER TABLE `card` ADD `elixir_cost`");
    expect(migration).not.toMatch(/DROP TABLE `card`|PRAGMA foreign_keys/);
  });
});
