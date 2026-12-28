// The owner's war decks of a week (specs/006-deck-doctor-v2 FR-020 to FR-024, research.md R3, R5). Pure.
import type { BattleCard } from "./deck-figures";
import type { WinRate } from "./decks";
import { deckKey } from "./records";
import { MIN_MODE_BATTLES } from "./samples";

const DECK_SIZE = 8;
const MAX_DECKS = 4;
/** Two decks sharing this many cards are versions of one: a deck edited in the week. */
const SAME_DECK_CARDS = 5;

export interface WarBattle {
  /** UTC ISO-8601. */
  time: string;
  type: string;
  /** The owner's cards in the order the game lists them: a duel's are its decks one after another. */
  cards: readonly BattleCard[];
}

export interface WarDeck {
  /** 1 to 4, by first use in the week, so a deck keeps its number when it is played again. */
  number: number;
  /** See records.ts `deckKey`. */
  deck: string;
  cards: readonly BattleCard[];
  lastUsed: string;
}

/** The 8-card decks in a battle: one for each round of a duel. None where they can't be told apart. */
export function decksIn({ type, cards }: Pick<WarBattle, "type" | "cards">): BattleCard[][] {
  const rounds = cards.length / DECK_SIZE;
  if (!Number.isInteger(rounds) || (rounds > 1 && !/duel/i.test(type))) return [];
  return Array.from({ length: rounds }, (_, i) => cards.slice(i * DECK_SIZE, (i + 1) * DECK_SIZE));
}

const shared = (a: readonly BattleCard[], b: readonly BattleCard[]) =>
  a.filter(({ id }) => b.some((card) => card.id === id)).length;

/** Up to 4 decks used in these battles, by number (FR-020). */
export function findWarDecks(battles: readonly WarBattle[]): WarDeck[] {
  // In the order played: battles by time, a duel's decks by round.
  const uses = battles
    .toSorted((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0))
    .flatMap((battle) =>
      decksIn(battle).map((cards) => ({ time: battle.time, deck: deckKey(cards), cards })),
    );
  const taken: typeof uses = [];
  for (const use of uses.toReversed()) {
    if (taken.length === MAX_DECKS) break;
    if (taken.every((t) => shared(t.cards, use.cards) < SAME_DECK_CARDS)) taken.push(use);
  }
  const firstUse = (deck: string) => uses.findIndex((use) => use.deck === deck);
  return taken
    .toSorted((a, b) => firstUse(a.deck) - firstUse(b.deck))
    .map(({ time, deck, cards }, i) => ({ number: i + 1, deck, cards, lastUsed: time }));
}

export interface SharedCards {
  /** Each card in two or more decks, with their numbers. */
  shared: { id: number; decks: number[] }[];
  /** How many different cards the decks hold. */
  different: number;
}

/** A card is the same whatever its slot (FR-023). */
export function sharedCards(decks: readonly Pick<WarDeck, "number" | "cards">[]): SharedCards {
  const found = new Map<number, Set<number>>();
  for (const { number, cards } of decks) {
    for (const { id } of cards) found.set(id, (found.get(id) ?? new Set()).add(number));
  }
  return {
    shared: [...found]
      .filter(([, numbers]) => numbers.size > 1)
      .map(([id, numbers]) => ({ id, decks: [...numbers] })),
    different: found.size,
  };
}

/** The deck the tab opens with (FR-024). `decks` are by number. */
export function selectedDeck(
  decks: readonly { number: number; rate: WinRate; hasSwap: boolean }[],
): number {
  const [lowest] = decks
    .filter(({ rate }) => rate.battles >= MIN_MODE_BATTLES)
    .toSorted(
      (a, b) =>
        // Whole numbers, so equal rates compare as equal.
        a.rate.wins * b.rate.battles - b.rate.wins * a.rate.battles || a.number - b.number,
    );
  return (lowest ?? decks.find((d) => d.hasSwap))?.number ?? 1;
}
