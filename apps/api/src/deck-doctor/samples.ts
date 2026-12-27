// The playbook's minimum samples (specs/004-deck-doctor FR-006). A figure from fewer battles is
// never shown or sent: only how many there are and how many are needed.

/** A deck's win rate in one mode. */
export const MIN_MODE_BATTLES = 5;
/** A card in the opponent's deck. */
export const MIN_CARD_BATTLES = 6;
/** One archetype. */
export const MIN_ARCHETYPE_BATTLES = 4;
export const MIN_LEVEL_BATTLES = 10;
/** The time pattern as a whole, and any one rate in it. */
export const MIN_TIME_BATTLES = 20;
export const MIN_TIME_RATE_BATTLES = 5;

export interface TooFew {
  status: "too_few";
  battles: number;
  needed: number;
}

export const tooFew = (battles: number, needed: number): TooFew => ({
  status: "too_few",
  battles,
  needed,
});
