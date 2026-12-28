// The daily top-player sample's counting rules (specs/004-deck-doctor FR-018, FR-019, FR-021;
// specs/006-deck-doctor-v2 FR-038). Pure. Decks go in and only counts per win condition, and per pair of
// cards, come out, so no player can be traced.
import type { BattleLog } from "../ingest/schemas";
import { hasRole } from "./card-roles";
import { averageElixir } from "./elixir";
import { isOneDeckBattle } from "./loss-rates";

/** One deck, as the battle log gives it. */
export type SampledDeck = readonly { id: number; elixirCost?: number | undefined }[];

export interface WinConditionCount {
  cardId: number;
  /** Sampled decks using it. */
  decks: number;
  /** The mean of those decks' average elixir. */
  averageElixir: number;
}

/** Battles and wins of sampled decks holding a win condition and another card (F4b FR-038). */
export interface PairCount {
  winConditionId: number;
  cardId: number;
  battles: number;
  /** A draw is a battle but not a win. */
  wins: number;
}

interface SampledBattle {
  deck: SampledDeck;
  won: boolean;
}

/**
 * The player's Path of Legends battles with one 8-card deck a side, newest first. `tag` is normalised,
 * as the schema's tags are.
 */
export function battlesFromLog(log: BattleLog, tag: string): SampledBattle[] {
  return (
    log
      .filter((b) => b.type === "pathOfLegend")
      // API times sort as text.
      .toSorted((a, b) => (a.battleTime < b.battleTime ? 1 : a.battleTime > b.battleTime ? -1 : 0))
      .flatMap(({ type, team, opponent }) => {
        const [own, other] = team.some((p) => p.tag === tag) ? [team, opponent] : [opponent, team];
        const player = own.find((p) => p.tag === tag);
        const [rival] = other;
        const ids = (side: typeof team) => side.map((p) => p.cards.map((c) => c.id));
        return player &&
          rival &&
          isOneDeckBattle({ type, ownerDecks: ids(own), opponentDecks: ids(other) })
          ? [{ deck: player.cards, won: player.crowns > rival.crowns }]
          : [];
      })
  );
}

/** Adds counts of the same pair up. Sorted by win condition, then card. */
export function addPairs(counts: readonly PairCount[]): PairCount[] {
  const totals = new Map<string, PairCount>();
  for (const count of counts) {
    const key = `${String(count.winConditionId)}:${String(count.cardId)}`;
    const total = totals.get(key);
    if (total) {
      total.battles += count.battles;
      total.wins += count.wins;
    } else totals.set(key, { ...count });
  }
  return [...totals.values()].sort(
    (a, b) => a.winConditionId - b.winConditionId || a.cardId - b.cardId,
  );
}

/** Counts each battle under each win condition of its deck, once for each other card in it. */
export const countPairs = (battles: readonly SampledBattle[]): PairCount[] =>
  addPairs(
    battles.flatMap(({ deck, won }) => {
      const ids = [...new Set(deck.map((c) => c.id))];
      return ids
        .filter((id) => hasRole(id, "winCondition"))
        .flatMap((winConditionId) =>
          ids
            .filter((id) => id !== winConditionId)
            .map((cardId) => ({ winConditionId, cardId, battles: 1, wins: won ? 1 : 0 })),
        );
    }),
  );

/** Adds counts up, each average weighted by its decks. Sorted by card ID. */
export function addCounts(counts: readonly WinConditionCount[]): WinConditionCount[] {
  const totals = new Map<number, { decks: number; elixir: number }>();
  for (const { cardId, decks, averageElixir: average } of counts) {
    const total = totals.get(cardId) ?? { decks: 0, elixir: 0 };
    totals.set(cardId, {
      decks: total.decks + decks,
      elixir: total.elixir + decks * average,
    });
  }
  return [...totals]
    .map(([cardId, { decks, elixir }]) => ({ cardId, decks, averageElixir: elixir / decks }))
    .sort((a, b) => a.cardId - b.cardId);
}

/** Counts the decks under each win condition they hold. A deck with no known cost is left out. */
export const countWinConditions = (decks: readonly SampledDeck[]): WinConditionCount[] =>
  addCounts(
    decks.flatMap((deck) => {
      const average = averageElixir(deck.map((c) => c.elixirCost ?? null));
      if (average === null) return [];
      return deck
        .filter((c) => hasRole(c.id, "winCondition"))
        .map((c) => ({ cardId: c.id, decks: 1, averageElixir: average }));
    }),
  );

/** Whether at least 90% of the players' logs were read (FR-021). Whole numbers: exact. */
export const isCompleteSample = (playersRead: number, players: number): boolean =>
  players > 0 && playersRead * 10 >= players * 9;

/** The most a sample's age may be before it is marked out of date (FR-021). */
export const SAMPLE_FRESH_MS = 48 * 3_600_000;
