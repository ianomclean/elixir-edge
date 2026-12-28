// What both tabs of the deck doctor say about one deck (specs/006-deck-doctor-v2 FR-006, FR-008,
// FR-011). Pure.
import { gameLevel, topLevelOf, type StoredLevel } from "./card-levels";
import type { Ideas, LadderView, LevelledCard } from "./contract";
import { winPercent, winRate } from "./decks";
import { findIdeas } from "./ideas";
import { winConditionOf } from "./ladder";
import type { CountedBattle, DeckCard } from "./records";
import { MIN_MODE_BATTLES, tooFew } from "./samples";
import type { OwnedCard } from "./swap";
import type { TopRate } from "./swaps";
import {
  elixirOf,
  rangeOf,
  sampleAge,
  shownCard,
  type DoctorData,
  type StoredCards,
  type TopRates,
} from "./views";

/** A card of the owner's in a battle, as stored. */
export interface BattleCard extends DeckCard, StoredLevel {}

export interface Collection {
  cards: StoredCards;
  /** The cards in the owner's latest profile snapshot. */
  owned: readonly OwnedCard[];
}

/** A stored card's elixir cost, or null. */
export const costIn = (cards: StoredCards) => (id: number) => cards.get(id)?.elixirCost ?? null;

/** The ID of the card a deck is named after (FR-008). */
export const namedAfter = (played: readonly BattleCard[], cards: StoredCards) =>
  winConditionOf(
    played.map((c) => c.id),
    costIn(cards),
  );

/** Everything the owner's levels can be compared on: their collection and the cards they played. */
export const topLevelFor = ({ owned }: Collection, ...played: (readonly BattleCard[])[]) =>
  topLevelOf(owned, ...played);

/** The cards with today's level, or the one they were played at if they aren't owned any more. */
export function levelled(
  { cards, owned }: Collection,
  played: readonly BattleCard[],
  topLevel: number,
): LevelledCard[] {
  const now = new Map(owned.map((card) => [card.id, card]));
  return played.map(({ id, slot, level, maxLevel }) => ({
    ...shownCard(cards, id, slot),
    slot,
    level: gameLevel(now.get(id) ?? { level, maxLevel }, topLevel),
  }));
}

export type DeckFigures = Pick<
  LadderView,
  "deck" | "cards" | "winCondition" | "elixir" | "range" | "winRate"
>;

/** A deck's cards and win rate. */
export function deckFigures(
  collection: Collection,
  deck: string,
  /** The deck's counted battles in the tab's mode, newest first. */
  battles: readonly CountedBattle[],
  played: readonly BattleCard[],
  topLevel: number,
): DeckFigures {
  const { cards } = collection;
  const shown = levelled(collection, played, topLevel);
  const named = namedAfter(played, cards);
  const rate = winRate(battles);
  return {
    deck,
    cards: shown,
    winCondition:
      named === null
        ? null
        : shownCard(cards, named, played.find((c) => c.id === named)?.slot ?? null),
    elixir: elixirOf(cards, shown),
    range: rangeOf(battles),
    winRate:
      rate.battles >= MIN_MODE_BATTLES
        ? {
            status: "ok",
            winPercent: winPercent(rate),
            battles: rate.battles,
            claim: "battles",
          }
        : tooFew(rate.battles, MIN_MODE_BATTLES),
  };
}

/** The swaps to try in a deck (FR-013). `taken`: cards that can't come in. */
export function ideasFor(
  data: Omit<DoctorData, "battles"> & { topRates: TopRates },
  { cards: deck, winCondition }: Pick<DeckFigures, "cards" | "winCondition">,
  battles: readonly CountedBattle[],
  topLevel: number,
  taken?: ReadonlySet<number>,
): Ideas {
  const { cards, owned, now } = data;
  return findIdeas({
    deck,
    winCondition,
    battles,
    cards,
    owned,
    topLevel,
    sample: sampleAge(data.sample, now),
    topRates: data.topRates.get(winCondition?.id ?? 0) ?? new Map<number, TopRate>(),
    ...(taken ? { taken } : {}),
  });
}
