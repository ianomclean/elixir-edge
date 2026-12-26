// Builds the deck doctor's responses from the owner's battles and the stored cards (specs/004-deck-
// doctor/contracts/deck-doctor-api.md). Pure: load.ts reads D1.
import type { Card, DeckCard, DeckView, Elixir, Mode, Overview, Range } from "./contract";
import { listDecks, modeRates, winPercent } from "./decks";
import { averageElixir } from "./elixir";
import { deckCards, type Battles, type CountedBattle } from "./records";

/** The stored cards by ID (F3's list, with F4's elixir cost). */
export type StoredCards = ReadonlyMap<number, { name: string; elixirCost: number | null }>;

export const cardOf = (cards: StoredCards, id: number): Card => ({
  id,
  name: cards.get(id)?.name ?? null,
});

export const namedDeck = (cards: StoredCards, deck: string): DeckCard[] =>
  (deckCards(deck) ?? []).map(({ id, slot }) => ({ ...cardOf(cards, id), slot }));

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

/** The "All decks" view (FR-003). */
export function overview({ counted }: Battles, cards: StoredCards): Overview {
  return {
    range: rangeOf(counted),
    decks: listDecks(counted).map((played) => {
      const deck = namedDeck(cards, played.deck);
      return { ...played, cards: deck, elixir: elixirOf(cards, deck) };
    }),
  };
}

const modesOf = (battles: readonly CountedBattle[]): Mode[] =>
  modeRates(battles).map((m) => {
    if (m.status === "too_few") return m;
    const { mode, status, rate } = m;
    const claim = `mode:${mode}`;
    return { mode, status, winPercent: winPercent(rate), battles: rate.battles, claim };
  });

/** One deck's view (FR-003), or null if the owner never played it in a counted battle. */
export function deckView({ counted }: Battles, cards: StoredCards, deck: string): DeckView | null {
  const battles = counted.filter((b) => b.deck === deck);
  const range = rangeOf(battles);
  if (!range) return null;
  return { deck, cards: namedDeck(cards, deck), range, modes: modesOf(battles) };
}
