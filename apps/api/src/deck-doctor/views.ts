// What both tabs of the deck doctor show about cards, decks and samples, from the owner's battles and
// the stored cards (specs/006-deck-doctor-v2/contracts/deck-doctor-api.md). Pure: load.ts reads D1.
import { pictureFor, type CardPictures } from "../cards/pictures";
import { isStale } from "../today/freshness";
import { hasRole } from "./card-roles";
import type { Card, Elixir, ElixirComparison, Range, ShownCard, ShownDeckCard } from "./contract";
import { averageElixir } from "./elixir";
import { deckCards, type Battles, type CountedBattle } from "./records";
import type { OwnedCard, TopRate } from "./swaps";
import { SAMPLE_FRESH_MS, type WinConditionCount } from "./top-decks";

export interface StoredCard extends CardPictures {
  name: string;
  elixirCost: number | null;
}

/** The stored cards by ID. */
export type StoredCards = ReadonlyMap<number, StoredCard>;

/** The latest complete top-deck sample. */
export interface TopDeckSample {
  sampledAt: string;
  counts: readonly WinConditionCount[];
}

/** For each win condition, the rate of each card in top players' decks with it (F4b FR-038). */
export type TopRates = ReadonlyMap<number, ReadonlyMap<number, TopRate>>;

/** What a tab is worked out from. */
export interface DoctorData {
  battles: Battles;
  cards: StoredCards;
  sample: TopDeckSample | null;
  /** The cards in the owner's latest profile snapshot. */
  owned: readonly OwnedCard[];
  now: Date;
}

export const cardOf = (cards: StoredCards, id: number): Card => ({
  id,
  name: cards.get(id)?.name ?? null,
});

/** A card with its cost and the picture for its slot; both null when it isn't stored yet. */
export function shownCard(
  cards: StoredCards,
  id: number,
  slot: ShownDeckCard["slot"] = null,
): ShownCard {
  const card = cards.get(id);
  return {
    ...cardOf(cards, id),
    elixirCost: card?.elixirCost ?? null,
    picture: card ? pictureFor(card, slot) : null,
  };
}

export const shownDeck = (cards: StoredCards, deck: string): ShownDeckCard[] =>
  (deckCards(deck) ?? []).map(({ id, slot }) => ({ ...shownCard(cards, id, slot), slot }));

export function elixirOf(cards: StoredCards, deck: readonly Card[]): Elixir {
  const cost = (id: number) => cards.get(id)?.elixirCost ?? null;
  return {
    average: averageElixir(deck.map(({ id }) => cost(id))),
    leftOut: deck.filter(({ id }) => cost(id) === null).map(({ id, name }) => ({ id, name })),
  };
}

/** The battles (newest first) and the dates they cover (FR-005). */
export function rangeOf(battles: readonly CountedBattle[]): Range | null {
  const [newest] = battles;
  const oldest = battles.at(-1);
  if (!newest || !oldest) return null;
  return { battles: battles.length, from: oldest.time, to: newest.time };
}

/** When the sample was taken, and whether that is over 48 hours ago (FR-021). */
export const sampleAge = (sample: TopDeckSample | null, now: Date) =>
  sample && {
    sampledAt: sample.sampledAt,
    outOfDate: isStale(sample.sampledAt, now, SAMPLE_FRESH_MS),
  };

export function elixirComparison(
  battles: number,
  { cards, sample, now }: Pick<DoctorData, "cards" | "sample" | "now">,
  deck: readonly Card[],
): ElixirComparison {
  return {
    ...elixirOf(cards, deck),
    battles,
    claim: "battles",
    sample: sampleAge(sample, now),
    topPlayers: deck
      .filter(({ id }) => hasRole(id, "winCondition"))
      .map(({ id }) => {
        const count = sample?.counts.find((c) => c.cardId === id);
        const card = cardOf(cards, id);
        return count
          ? { card, decks: count.decks, average: count.averageElixir }
          : { card, decks: 0 as const };
      }),
  };
}
