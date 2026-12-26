// The owner's decks and their win rates (specs/004-deck-doctor FR-002, FR-007). Pure.
import type { CountedBattle, Mode } from "./records";
import { MIN_MODE_BATTLES, tooFew, type TooFew } from "./samples";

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

/** A win rate and the battles behind it. A draw is a battle but not a win (FR-004). */
export interface WinRate {
  battles: number;
  wins: number;
}

export const winRate = (battles: readonly Pick<CountedBattle, "result">[]): WinRate => ({
  battles: battles.length,
  wins: battles.filter((b) => b.result === "win").length,
});

export const winPercent = (rate: WinRate) => Math.round((100 * rate.wins) / rate.battles);

const MODES: readonly Mode[] = ["ladder_pol", "war", "other"];

export type ModeRate = { mode: Mode } & ({ status: "ok"; rate: WinRate } | TooFew);

/** One deck's win rate in each mode, or how many battles it needs (FR-006, FR-007). */
export const modeRates = (battles: readonly CountedBattle[]): ModeRate[] =>
  MODES.map((mode) => {
    const rate = winRate(battles.filter((b) => b.mode === mode));
    return rate.battles >= MIN_MODE_BATTLES
      ? { mode, status: "ok", rate }
      : { mode, ...tooFew(rate.battles, MIN_MODE_BATTLES) };
  });
