import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { loadBattles, loadCards, loadOwned, loadSample } from "../../src/deck-doctor/load";
import { deckView, overview } from "../../src/deck-doctor/views";
import { clearTodayTables, countingDb, deck, storedCards } from "../support/f3";
import { OWNER_TAG } from "../support/f2";
import { syncEnv } from "../support/sync";

// SC-005, SC-009 and research.md R1: the deck doctor over 5,000 stored battles, years of play.
const BATTLES = 5000;
/** D1's free daily limit is 5,000,000 rows read; 25 openings must stay under half of it. */
const ROWS_PER_REQUEST = 5_000_000 / 2 / 25;

beforeAll(async () => {
  await clearTodayTables();
  const decks = Array.from({ length: 20 }, (_, i) =>
    storedCards(deck(26000000 + i, 26000021 + (i % 3))),
  );
  // Made in SQL: one statement a table is far quicker than one a battle.
  const numbers = `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ${String(BATTLES - 1)})`;
  const player = (role: string, tag: string, stride: number) =>
    env.DB.prepare(
      `${numbers} INSERT INTO battle_player (battle_id, role, position, tag, cards)
       SELECT 'scale-' || i, ?, 0, ?, json_extract(?, '$[' || (i / CAST(? AS INTEGER) % 20) || ']') FROM n`,
    ).bind(role, tag, JSON.stringify(decks), stride);
  await env.DB.batch([
    env.DB.prepare(
      `${numbers} INSERT INTO battle (battle_id, battle_time, stored_at, type, game_mode_id,
         game_mode_name, mode_class, owner_crowns, opponent_crowns, result)
       SELECT 'scale-' || i, strftime('%Y-%m-%dT%H:%M:%S.000Z', 1700000000 + i * 4000, 'unixepoch'), '2026-01-01',
         'PvP', 1, 'Ladder', 'ladder_pol', 1, 0, iif(i % 2, 'win', 'loss') FROM n`,
    ),
    player("owner", OWNER_TAG, 1),
    player("opponent", "#PQL00088", 7),
  ]);
}, 60_000);

describe("over 5,000 battles", () => {
  it("reads under 100,000 rows a request, and answers well within 2 seconds", async () => {
    const { db, rowsRead } = countingDb();
    const doctorEnv = syncEnv({ DB: db });
    const started = performance.now();
    const [battles, cards, sample, owned] = await Promise.all([
      loadBattles(doctorEnv),
      loadCards(db),
      loadSample(db),
      loadOwned(doctorEnv),
    ]);
    const all = overview(battles, cards);
    const data = { battles, cards, sample, owned, now: new Date() };
    const one = deckView(data, all.decks[0]?.deck ?? "");
    const took = performance.now() - started;

    expect(all.range?.battles).toBe(BATTLES);
    expect(one?.range.battles).toBeGreaterThan(100);
    expect(rowsRead()).toBeGreaterThan(BATTLES);
    expect(rowsRead()).toBeLessThan(ROWS_PER_REQUEST);
    expect(took).toBeLessThan(1500);
  }, 60_000);
});
