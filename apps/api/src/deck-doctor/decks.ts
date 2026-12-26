// The owner's decks (specs/004-deck-doctor FR-002). Pure.
import type { CountedBattle } from "./records";

export interface PlayedDeck {
  deck: string;
  battles: number;
  /** UTC ISO-8601. */
  lastPlayed: string;
}

/** Every deck in the battles (newest first), the most recently played first. */
export function listDecks(battles: readonly CountedBattle[]): PlayedDeck[] {
  const decks = new Map<string, PlayedDeck>();
  for (const { deck, time } of battles) {
    const known = decks.get(deck);
    if (known) known.battles += 1;
    else decks.set(deck, { deck, battles: 1, lastPlayed: time });
  }
  return [...decks.values()];
}
