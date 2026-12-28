// The Ladder deck's win rate over the last days (specs/006-deck-doctor-v2 FR-009). Pure.
import { ukDay, ukMidnight } from "../today/uk-time";
import { winRate, type WinRate } from "./decks";
import type { CountedBattle } from "./records";
import { MIN_MODE_BATTLES, tooFew, type TooFew } from "./samples";

const POINTS = 10;

/** Each point covers this many UK days, its own included. */
export const WINDOW_DAYS = 10;
const DAY_MS = 86_400_000;

/** A UK day by its date. Noon is on that day in summer and winter time. */
const noonOf = (day: string, daysLater = 0) =>
  new Date(Date.parse(`${day}T12:00:00.000Z`) + daysLater * DAY_MS);

/** Whether it is a date, such as 2026-12-10. */
export function isDay(value: string): boolean {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const noon = noonOf(value);
  return !Number.isNaN(noon.getTime()) && noon.toISOString().startsWith(value);
}

/** The 10 UK days ending on `day`, as UTC times: from the first, up to but not including `before`. */
export const windowEnding = (day: string) => ({
  from: ukMidnight(noonOf(day, 1 - WINDOW_DAYS)).toISOString(),
  before: ukMidnight(noonOf(day, 1)).toISOString(),
});

/** A day's point: the win rate over the 10 days ending on it, or a gap with too few battles. */
export type TrendPoint = { day: string } & ({ status: "ok"; rate: WinRate } | TooFew);

/** One point for each of the last 10 UK days, oldest first, today last. */
export function trendOf(battles: readonly CountedBattle[], now: Date): TrendPoint[] {
  const today = ukDay(now);
  return Array.from({ length: POINTS }, (_, i): TrendPoint => {
    const day = noonOf(today, i + 1 - POINTS)
      .toISOString()
      .slice(0, 10);
    const { from, before } = windowEnding(day);
    const rate = winRate(battles.filter((b) => b.time >= from && b.time < before));
    return rate.battles >= MIN_MODE_BATTLES
      ? { day, status: "ok", rate }
      : { day, ...tooFew(rate.battles, MIN_MODE_BATTLES) };
  });
}
