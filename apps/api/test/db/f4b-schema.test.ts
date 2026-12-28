import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import migration from "../../migrations/0005_deck_doctor_v2.sql?raw";
import { clearTopDecks } from "../support/top-decks";

// The F4b table and columns (specs/006-deck-doctor-v2/data-model.md), created by
// migrations/0005_deck_doctor_v2.sql.
const T = "2026-12-10T07:15:00.000Z";
const HOST = "https://api-assets.clashroyale.com/cards/300/x.png";
const PICTURES = ["picture", "picture_evolution", "picture_hero"];

async function columns(table: string): Promise<string[]> {
  const { results } = await env.DB.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
  return results.map((r) => r.name);
}
const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();
const pair = (batch: number, winCondition: number, card: number, battles: number, wins: number) =>
  run(
    `INSERT INTO top_deck_pair (sampled_at, batch, win_condition_id, card_id, battles, wins)
     VALUES (?, ?, ?, ?, ?, ?)`,
    T,
    batch,
    winCondition,
    card,
    battles,
    wins,
  );

beforeEach(async () => {
  await clearTopDecks();
  await run("DELETE FROM card");
});

describe("F4b schema", () => {
  it("has exactly the columns data-model.md lists, with no player's data (FR-033, FR-038)", async () => {
    expect(await columns("card")).toEqual(["id", "name", "elixir_cost", ...PICTURES]);
    expect(await columns("top_deck_pair")).toEqual([
      "sampled_at",
      "batch",
      "win_condition_id",
      "card_id",
      "battles",
      "wins",
    ]);
  });

  it.each(PICTURES)("holds only the game's own picture host in %s, or nothing", async (column) => {
    const insert = `INSERT INTO card (id, name, ${column}) VALUES (?, 'Test', ?)`;
    await run(insert, 1, null);
    await run(insert, 2, HOST);
    for (const bad of [HOST.replace("https", "http"), "https://example.com/x.png", ""]) {
      await expect(run(insert, 3, bad), bad).rejects.toThrow(/CHECK/);
    }
  });

  it("holds one row per pair in a batch, and refuses impossible counts", async () => {
    await pair(0, 1, 2, 5, 5);
    await pair(1, 1, 2, 5, 0);
    await expect(pair(0, 1, 2, 6, 1)).rejects.toThrow(/UNIQUE/);
    await expect(pair(-1, 1, 3, 5, 1)).rejects.toThrow(/CHECK/);
    await expect(pair(0, 3, 3, 5, 1)).rejects.toThrow(/CHECK/);
    await expect(pair(0, 1, 4, 0, 0)).rejects.toThrow(/CHECK/);
    await expect(pair(0, 1, 5, 5, 6)).rejects.toThrow(/CHECK/);
    await expect(pair(0, 1, 6, 5, -1)).rejects.toThrow(/CHECK/);
  });

  it("only adds: every stored card stays", () => {
    expect(migration).not.toMatch(/DROP|PRAGMA|INSERT/);
  });
});
