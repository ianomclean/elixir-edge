// Card levels on the game's own scale (specs/006-deck-doctor-v2 FR-011, research.md R7). The API counts
// a level within its card's rarity, so 11 of 11 and 16 of 16 are the same strength. Pure.

export interface StoredLevel {
  level: number;
  /** The card's own maximum: it differs by rarity. */
  maxLevel: number;
}

/** The game's highest card level: the highest maximum of any card known. 0 with no cards. */
export const topLevelOf = (...cards: readonly (readonly StoredLevel[])[]): number =>
  cards.flat().reduce((top, { maxLevel }) => Math.max(top, maxLevel), 0);

/** A card's level as the game shows it. */
export const gameLevel = ({ level, maxLevel }: StoredLevel, topLevel: number): number =>
  topLevel - (maxLevel - level);
