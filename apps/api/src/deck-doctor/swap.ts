// The swap a coverage gap's suggestion names (specs/004-deck-doctor FR-016, research.md R6). Pure:
// the same data always gives the same swap.
import { hasRole, type CardRole } from "./card-roles";
import { checkCoverage, type CoverageItem } from "./coverage";

/** A card in the owner's latest profile snapshot. */
export interface OwnedCard {
  id: number;
  level: number;
  /** The card's own maximum level. */
  maxLevel: number;
}

export interface Swap {
  add: number;
  remove: number;
}

export type Gap = Exclude<CoverageItem, "building">;

/** Whether a card would count towards the missing item in this deck. */
function fills(gap: Gap, id: number, deck: readonly number[]): boolean {
  const has = (role: CardRole) => hasRole(id, role);
  if (gap !== "secondSpell") return has(gap);
  // A second small spell only counts beside a first one.
  const hasSmall = deck.some((card) => hasRole(card, "smallSpell"));
  return has("bigSpell") || (hasSmall && has("smallSpell"));
}

/** Whether the deck, without this card, still meets every item it met. The building is optional. */
function opensNoGap(deck: readonly number[], removed: number): boolean {
  const left = checkCoverage(deck.filter((id) => id !== removed));
  return checkCoverage(deck).every(
    ({ item, status }) =>
      item === "building" ||
      status !== "met" ||
      left.some((after) => after.item === item && after.status === "met"),
  );
}

/** Levels below a card's own maximum: one scale for every rarity (research.md R4). */
const below = (card: OwnedCard) => card.maxLevel - card.level;

/**
 * The owner's highest-level card that fills the gap, for the deck's card closest to it in elixir that
 * can go. Null when there is no such pair, or the name or cost of either isn't stored. Ties go to
 * the lower card ID.
 */
export function findSwap(
  gap: Gap,
  deck: readonly number[],
  owned: readonly OwnedCard[],
  /** A card's elixir cost, or null when its name or cost isn't stored. */
  costOf: (id: number) => number | null,
): Swap | null {
  const [add] = owned
    .filter(({ id }) => !deck.includes(id) && fills(gap, id, deck) && costOf(id) !== null)
    .toSorted((a, b) => below(a) - below(b) || a.id - b.id);
  if (!add) return null;
  const cost = costOf(add.id) ?? 0;
  const [remove] = deck
    .flatMap((id) => {
      const own = costOf(id);
      const stays = own === null || hasRole(id, "winCondition") || fills(gap, id, deck);
      return stays || !opensNoGap(deck, id) ? [] : [{ id, apart: Math.abs(own - cost) }];
    })
    .toSorted((a, b) => a.apart - b.apart || a.id - b.id);
  return remove ? { add: add.id, remove: remove.id } : null;
}
