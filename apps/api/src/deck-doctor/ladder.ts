// Which deck the Ladder deck tab is about, and what a deck is named after (specs/006-deck-doctor-v2
// FR-008). Pure.
import { hasRole } from "./card-roles";
import type { CountedBattle } from "./records";

const LAST_BATTLES = 50;

export interface LadderDeck {
  deck: string;
  /** Battles it was used in, of the last `of` ladder and Path of Legends battles. */
  used: number;
  of: number;
}

/**
 * The deck used most in the last 50 counted ladder and Path of Legends battles, given all counted ones
 * newest first. Decks are met newest first, so the first with the highest count was played last.
 */
export function chooseLadderDeck(counted: readonly CountedBattle[]): LadderDeck | null {
  const last = counted.filter((b) => b.mode === "ladder_pol").slice(0, LAST_BATTLES);
  const uses = new Map<string, number>();
  for (const { deck } of last) uses.set(deck, (uses.get(deck) ?? 0) + 1);
  let best: LadderDeck | null = null;
  for (const [deck, used] of uses) {
    if (!best || used > best.used) best = { deck, used, of: last.length };
  }
  return best;
}

/** The card a deck is named after: its win condition that costs most, then the lower ID. Or null. */
export function winConditionOf(
  deck: readonly number[],
  costOf: (id: number) => number | null,
): number | null {
  const [first] = deck
    .filter((id) => hasRole(id, "winCondition"))
    .toSorted((a, b) => (costOf(b) ?? -1) - (costOf(a) ?? -1) || a - b);
  return first ?? null;
}
