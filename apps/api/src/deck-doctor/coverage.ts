// The coverage checklist: which jobs a deck's cards can do, by the card-role list (specs/004-deck-
// doctor FR-010, FR-015). Pure.
import { hasRole, isClassified } from "./card-roles";

/** In FR-010's order. */
export type CoverageItem =
  "hitsAir" | "smallSpell" | "secondSpell" | "winCondition" | "tankKiller" | "building";

export interface Coverage {
  item: CoverageItem;
  /**
   * `optional`: missing, but a deck can do without it. `unknown`: missing, unless a card that isn't on
   * the list does it.
   */
  status: "met" | "gap" | "optional" | "unknown";
  have: number;
  need: number;
  /** The deck's cards that count towards it. */
  cards: number[];
}

const sizedSpells = (deck: readonly number[]) =>
  deck.filter((id) => hasRole(id, "smallSpell") || hasRole(id, "bigSpell"));

/** A big spell, or a second spell of any size: the big ones, else both of the small ones. */
function secondSpell(deck: readonly number[]): number[] {
  const big = deck.filter((id) => hasRole(id, "bigSpell"));
  if (big.length > 0) return big;
  const sized = sizedSpells(deck);
  return sized.length > 1 ? sized : [];
}

const RULES: Record<CoverageItem, { need: number; find: (deck: readonly number[]) => number[] }> = {
  hitsAir: { need: 2, find: (deck) => deck.filter((id) => hasRole(id, "hitsAir")) },
  smallSpell: { need: 1, find: (deck) => deck.filter((id) => hasRole(id, "smallSpell")) },
  secondSpell: { need: 1, find: secondSpell },
  winCondition: { need: 1, find: (deck) => deck.filter((id) => hasRole(id, "winCondition")) },
  tankKiller: { need: 1, find: (deck) => deck.filter((id) => hasRole(id, "tankKiller")) },
  building: { need: 1, find: (deck) => deck.filter((id) => hasRole(id, "building")) },
};
const ITEMS: readonly CoverageItem[] = [
  "hitsAir",
  "smallSpell",
  "secondSpell",
  "winCondition",
  "tankKiller",
  "building",
];

export const unclassified = (deck: readonly number[]): number[] =>
  deck.filter((id) => !isClassified(id));

/** The checklist for a deck's card IDs. */
export function checkCoverage(deck: readonly number[]): Coverage[] {
  const hasUnknown = unclassified(deck).length > 0;
  return ITEMS.map((item) => {
    const { need, find } = RULES[item];
    const cards = find(deck);
    const missing = hasUnknown ? "unknown" : item === "building" ? "optional" : "gap";
    const status = cards.length >= need ? "met" : missing;
    return { item, status, have: cards.length, need, cards };
  });
}

export type ChipName = "winCondition" | "smallSpell" | "bigSpell" | "airDefence" | "building";

export interface Chip extends Omit<Coverage, "item" | "status"> {
  chip: ChipName;
  status: "met" | "gap" | "unknown";
  /** What a met big spell is met by; null otherwise. */
  metBy: "bigSpell" | "secondSmallSpell" | null;
}

/** The chips in specs/006-deck-doctor-v2 FR-018's order, and the check behind each. */
const CHIPS: readonly [ChipName, CoverageItem][] = [
  ["winCondition", "winCondition"],
  ["smallSpell", "smallSpell"],
  ["bigSpell", "secondSpell"],
  ["airDefence", "hitsAir"],
  ["building", "building"],
];

/** The five chips. A missing building shows as a gap here, though it causes no swap. */
export function deckChips(deck: readonly number[]): Chip[] {
  const checks = checkCoverage(deck);
  return CHIPS.flatMap(([chip, item]) =>
    checks
      .filter((check) => check.item === item)
      .map(({ status, have, need, cards }) => ({
        chip,
        status: status === "optional" ? "gap" : status,
        have,
        need,
        cards,
        metBy:
          chip !== "bigSpell" || status !== "met"
            ? null
            : cards.some((id) => hasRole(id, "bigSpell"))
              ? "bigSpell"
              : "secondSmallSpell",
      })),
  );
}
