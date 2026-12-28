// Win rates and the battles behind them (specs/004-deck-doctor FR-004, FR-007). Pure.
import type { CountedBattle } from "./records";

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
