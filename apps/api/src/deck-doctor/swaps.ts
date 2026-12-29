// Which card could come in for which, and in what order to try them (specs/006-deck-doctor-v2 FR-015,
// FR-016, research.md R6). Pure: the same data always gives the same order.
import { hasRole, isClassified, type CardRole } from "./card-roles";
import { checkCoverage, type CoverageItem } from "./coverage";

/** Battles a card needs in the top-player sample before its win rate there counts (FR-016). */
export const MIN_TOP_PLAYER_BATTLES = 20;
const HEAVY_TROOP_COST = 5;
/** The game numbers troops from 26000000, buildings from 27000000 and spells from 28000000. */
const isTroop = (id: number) => Math.floor(id / 1_000_000) === 26;

/** Battles, and how many were won: a draw is a battle but not a win. */
/** A card in the owner's latest profile snapshot. */
export interface OwnedCard {
  id: number;
  level: number;
  /** The card's own maximum level. */
  maxLevel: number;
}

export interface TopRate {
  battles: number;
  wins: number;
}

export interface SwapData {
  /** The deck's card IDs. */
  deck: readonly number[];
  /** The cards in the owner's latest profile snapshot. */
  owned: readonly OwnedCard[];
  /** A card's elixir cost, or null when its name or cost isn't stored. */
  costOf: (id: number) => number | null;
  /** Each card's rate in top players' decks with this deck's win condition (FR-038). */
  topRates: ReadonlyMap<number, TopRate>;
  /** Cards that can't come in: those in the other war decks (FR-024). */
  taken?: ReadonlySet<number>;
}

export interface Swap {
  out: number;
  in: number;
}

/** What the card in must do to answer a card the deck loses to: the first row of FR-015 that fits. */
export function answerTo(
  card: number,
  { deck, costOf }: Pick<SwapData, "deck" | "costOf">,
): CoverageItem | null {
  if (hasRole(card, "swarm")) return "smallSpell";
  if (hasRole(card, "flies")) return "hitsAir";
  const cost = costOf(card);
  if (!isTroop(card) || !isClassified(card) || cost === null) return null;
  if (cost >= HEAVY_TROOP_COST) return "tankKiller";
  const mayHaveBuilding = deck.some((id) => hasRole(id, "building") || !isClassified(id));
  return hasRole(card, "winCondition") && !mayHaveBuilding ? "building" : null;
}

/** Whether a card counts towards an item in this deck. */
export function fills(item: CoverageItem, id: number, deck: readonly number[]): boolean {
  const has = (role: CardRole) => hasRole(id, role);
  if (item !== "secondSpell") return has(item);
  // A second small spell only counts beside a first one.
  const hasSmall = deck.some((card) => hasRole(card, "smallSpell"));
  return has("bigSpell") || (hasSmall && has("smallSpell"));
}

/** Whether everything the deck has, it still has without this card, or with the building put in. */
function opensNoGap(deck: readonly number[], out: number, buildingIn: boolean): boolean {
  const left = checkCoverage(deck.filter((id) => id !== out));
  return checkCoverage(deck).every(
    ({ item, status }) =>
      status !== "met" ||
      (item === "building" && buildingIn) ||
      left.some((after) => after.item === item && after.status === "met"),
  );
}

/** Below 0 when `a` has the better rate. One with too few battles has none, and comes after. */
function byTopRate(a: TopRate | undefined, b: TopRate | undefined): number {
  const [hasA, hasB] = [a, b].map((r) => r !== undefined && r.battles >= MIN_TOP_PLAYER_BATTLES);
  if (!a || !b || !hasA || !hasB) return Number(hasB) - Number(hasA);
  // Whole numbers, so equal rates compare as equal.
  return b.wins * a.battles - a.wins * b.battles;
}

/** Every swap that fills the item, the best first (FR-016). */
export function rankSwaps(
  item: CoverageItem,
  { deck, owned, costOf, topRates, taken }: SwapData,
): Swap[] {
  const removable = deck.filter(
    (id) => costOf(id) !== null && !hasRole(id, "winCondition") && !fills(item, id, deck),
  );
  return owned
    .flatMap((card) => {
      const cost = costOf(card.id);
      if (deck.includes(card.id) || taken?.has(card.id) || cost === null) return [];
      if (!fills(item, card.id, deck)) return [];
      const apart = (id: number) => Math.abs((costOf(id) ?? 0) - cost);
      const [out] = removable
        .filter((id) => opensNoGap(deck, id, hasRole(card.id, "building")))
        .sort((a, b) => apart(a) - apart(b) || a - b);
      if (out === undefined) return [];
      // Levels below its own maximum: one scale for every rarity (FR-011).
      const below = card.maxLevel - card.level;
      return [{ in: card.id, out, below, apart: apart(out), rate: topRates.get(card.id) }];
    })
    .sort(
      (a, b) => byTopRate(a.rate, b.rate) || a.below - b.below || a.apart - b.apart || a.in - b.in,
    )
    .map((swap) => ({ in: swap.in, out: swap.out }));
}
