// The Ladder deck's win rate over the last days (specs/006-deck-doctor-v2 FR-009). Pure.
import { ukMidnight } from "../today/uk-time";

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
