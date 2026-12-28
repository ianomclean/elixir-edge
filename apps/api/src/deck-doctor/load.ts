// Reads what the deck doctor needs from D1 (specs/004-deck-doctor research.md R1). Stored data only:
// never the game API (FR-027).
import { z } from "zod";
import { StoredCardSchema } from "../battles/normalise";
import type { Env } from "../env";
import { normaliseTag } from "../ingest/client";
import { parseBattles, type Battles } from "./records";
import type { OwnedCard } from "./swap";
import type { TopRate } from "./swaps";
import type { BattleCard } from "./deck-figures";
import type { WarBattle } from "./war-decks";
import { WEEK_MS, type RaceSnapshot } from "./war-week";
import type { StoredCard, StoredCards, TopDeckSample, TopRates } from "./views";

export type DoctorEnv = Pick<Env, "DB" | "CR_PLAYER_TAG">;

const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7];
const each = (sql: (path: string) => string, join: string) =>
  EIGHT.map((i) => sql(`$[${String(i)}]`)).join(join);
/** How far a deck's 8 cards are below their maximum levels, in total. */
const belowMax = (side: string) =>
  each(
    (card) =>
      `json_extract(${side}.cards, '${card}.maxLevel') - json_extract(${side}.cards, '${card}.level')`,
    " + ",
  );
const cardIds = (side: string) => each((card) => `json_extract(${side}.cards, '${card}.id')`, ", ");

/** Whether the battle has this other player: 1 or 0. */
const has = (role: string, position: number) =>
  `EXISTS (SELECT 1 FROM battle_player t WHERE t.battle_id = me.battle_id
     AND t.role = '${role}' AND t.position = ${String(position)})`;

/** One battle, as records.ts reads it (BattleRecord). */
const RECORD = `json_array(
  me.rowid, b.battle_time, b.mode_class, b.result, b.type,
  ${cardIds("me").replaceAll(", json", " || ',' || json")} || ' ' ||
    ${each((card) => `coalesce(substr(json_extract(me.cards, '${card}.slot'), 1, 1), '-')`, " || ")},
  json_array_length(me.cards), ${has("teammate", 0)},
  json_array(${cardIds("o")}), json_array_length(o.cards), ${has("opponent", 1)},
  (${belowMax("o")}) - (${belowMax("me")}))`;

/**
 * Every battle of the owner's, a month to a row, so no value nears D1's 2 MB limit. Cards are read by
 * fixed path: D1 counts each element json_each unpacks as a row read, ten times as many. CROSS JOIN
 * starts from the owner's rows, as in the Today screen.
 */
const BATTLES = `SELECT '[' || group_concat(${RECORD}) || ']' AS records
  FROM battle_player me
  CROSS JOIN battle b ON b.battle_id = me.battle_id
  CROSS JOIN battle_player o
    ON o.battle_id = me.battle_id AND o.role = 'opponent' AND o.position = 0
  WHERE me.role = 'owner' AND me.tag = ?
  GROUP BY substr(b.battle_time, 1, 7)`;

export async function loadBattles(env: DoctorEnv): Promise<Battles> {
  const { results } = await env.DB.prepare(BATTLES)
    .bind(normaliseTag(env.CR_PLAYER_TAG))
    .all<{ records: string }>();
  return parseBattles(results.map((r) => r.records));
}

export async function loadCards(db: D1Database): Promise<StoredCards> {
  const { results } = await db
    .prepare(
      `SELECT id, name, elixir_cost AS elixirCost, picture, picture_evolution AS pictureEvolution,
         picture_hero AS pictureHero FROM card`,
    )
    .all<StoredCard & { id: number }>();
  return new Map(results.map(({ id, ...card }) => [id, card]));
}

/** The latest complete sample (FR-021): batch 0 of the one row left when a sample finishes. */
export async function loadSample(db: D1Database): Promise<TopDeckSample | null> {
  const { results } = await db
    .prepare(
      `SELECT s.sampled_at AS sampledAt, w.card_id AS cardId, w.decks, w.average_elixir AS averageElixir
       FROM (SELECT sampled_at FROM top_deck_sample WHERE batch = 0
             ORDER BY sampled_at DESC LIMIT 1) s
       LEFT JOIN top_deck_win_condition w ON w.sampled_at = s.sampled_at AND w.batch = 0`,
    )
    .all<
      { sampledAt: string } & (
        | { cardId: number; decks: number; averageElixir: number }
        // A sample in which no deck had a win condition on the list.
        | { cardId: null }
      )
    >();
  const [first] = results;
  if (!first) return null;
  return { sampledAt: first.sampledAt, counts: results.filter((r) => r.cardId !== null) };
}

/** Battles and wins with each card in the complete sample's decks holding a win condition (F4b FR-038). */
export async function loadTopRates(
  db: D1Database,
  sample: TopDeckSample | null,
  winConditions: readonly (number | null)[],
): Promise<TopRates> {
  const rates = new Map<number, Map<number, TopRate>>();
  if (!sample) return rates;
  const { results } = await db
    .prepare(
      `SELECT p.win_condition_id AS winCondition, p.card_id AS card, p.battles, p.wins
       FROM json_each(?) listed CROSS JOIN top_deck_pair p
       ON p.sampled_at = ? AND p.batch = 0 AND p.win_condition_id = listed.value`,
    )
    .bind(JSON.stringify([...new Set(winConditions)].filter((id) => id !== null)), sample.sampledAt)
    .all<{ winCondition: number; card: number } & TopRate>();
  for (const { winCondition, card, battles, wins } of results) {
    const cards = rates.get(winCondition) ?? new Map<number, TopRate>();
    rates.set(winCondition, cards.set(card, { battles, wins }));
  }
  return rates;
}

/** profile_snapshot.cards: only what a swap needs. */
const OwnedCardsSchema = z.array(z.object({ id: z.int(), level: z.int(), maxLevel: z.int() }));

/** The cards in the owner's latest profile snapshot (FR-016), or none before the first. */
export async function loadOwned(env: DoctorEnv): Promise<OwnedCard[]> {
  const row = await env.DB.prepare(
    "SELECT cards FROM profile_snapshot WHERE player_tag = ? ORDER BY taken_at DESC LIMIT 1",
  )
    .bind(normaliseTag(env.CR_PLAYER_TAG))
    .first<{ cards: string }>();
  return row ? OwnedCardsSchema.parse(JSON.parse(row.cards)) : [];
}

/**
 * The owner's cards in these battles, by battle_player row number, in the order the game lists them:
 * a deck's own order, or a duel's decks one after the other.
 */
export async function loadBattleCards(
  db: D1Database,
  rows: readonly number[],
): Promise<Map<number, BattleCard[]>> {
  const { results } = await db
    .prepare(
      `SELECT me.rowid AS row, me.cards FROM json_each(?) listed
       CROSS JOIN battle_player me ON me.rowid = listed.value`,
    )
    .bind(JSON.stringify(rows))
    .all<{ row: number; cards: string }>();
  const Cards = z.array(StoredCardSchema);
  return new Map(
    results.map(({ row, cards }) => [
      row,
      Cards.parse(JSON.parse(cards)).toSorted((a, b) => a.position - b.position),
    ]),
  );
}

/** The configured clan's race snapshots of the last 7 days, oldest first. */
export async function loadRaceSnapshots(
  env: Pick<Env, "DB" | "CR_CLAN_TAG">,
  now: Date,
): Promise<RaceSnapshot[]> {
  const { results } = await env.DB.prepare(
    `SELECT taken_at AS takenAt, period_index AS periodIndex, period_type AS periodType
     FROM race_snapshot WHERE clan_tag = ? AND taken_at >= ? ORDER BY taken_at`,
  )
    .bind(normaliseTag(env.CR_CLAN_TAG), new Date(now.getTime() - WEEK_MS).toISOString())
    .all<RaceSnapshot>();
  return results;
}

/** The owner's war battles from a time on, with their cards: duels and boat battles too. */
export async function loadWarBattles(env: DoctorEnv, since: string): Promise<WarBattle[]> {
  const { results } = await env.DB.prepare(
    `SELECT b.battle_time AS time, b.type, me.rowid AS row FROM battle b
     CROSS JOIN battle_player me ON me.battle_id = b.battle_id AND me.role = 'owner' AND me.tag = ?
     WHERE b.battle_time >= ? AND b.mode_class = 'war'`,
  )
    .bind(normaliseTag(env.CR_PLAYER_TAG), since)
    .all<{ time: string; type: string; row: number }>();
  const cards = await loadBattleCards(
    env.DB,
    results.map((r) => r.row),
  );
  return results.map(({ time, type, row }) => ({ time, type, cards: cards.get(row) ?? [] }));
}
