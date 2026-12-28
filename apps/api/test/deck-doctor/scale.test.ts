import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { LadderSchema, WarSchema } from "../../src/deck-doctor/contract";
import { deckDoctorRoutes } from "../../src/deck-doctor/routes";
import { clearTodayTables, countingDb, deck, storedCards } from "../support/f3";
import { CLAN_TAG, OWNER_TAG } from "../support/f2";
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
       SELECT 'scale-' || i, strftime('%Y-%m-%dT%H:%M:%S.000Z', 'now', ((i - ${String(BATTLES)}) * 4000) || ' seconds'), '2026-01-01',
         'PvP', 1, 'Ladder', iif(i / 20 % 5, 'ladder_pol', 'war'), 1, 0, iif(i % 2, 'win', 'loss') FROM n`,
    ),
    player("owner", OWNER_TAG, 1),
    player("opponent", "#PQL00088", 7),
  ]);
}, 60_000);

describe("over 5,000 battles", () => {
  it.each(["/ladder", "/war"])(
    "%s reads under 100,000 rows, and answers well within 2 seconds",
    async (path) => {
      const { db, rowsRead } = countingDb();
      const started = performance.now();
      // Without Access and Sentry in front, which can't have the counting database.
      const res = await deckDoctorRoutes.request(
        path,
        {},
        syncEnv({ DB: db, CR_CLAN_TAG: CLAN_TAG }),
      );
      const body: unknown = await res.json();
      const took = performance.now() - started;

      if (path === "/ladder") expect(LadderSchema.parse(body).deck?.range?.battles).toBe(200);
      else expect(WarSchema.parse(body).decks).not.toHaveLength(0);
      expect(rowsRead()).toBeGreaterThan(BATTLES);
      expect(rowsRead()).toBeLessThan(ROWS_PER_REQUEST);
      expect(took).toBeLessThan(1500);
    },
    60_000,
  );
});
