// The UK day (specs/003-today-screen research.md R2, FR-007, FR-012, FR-013): "today" starts at
// midnight in Europe/London, whatever the viewer's device is set to. Stored times stay in UTC.

/** A record from before midnight is a baseline only if taken at most this long before it. */
export const BASELINE_WINDOW_MS = 2 * 3_600_000;

const LONDON = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
});

/** The date and hour a London clock shows. */
function londonClock(at: Date): { year: number; month: number; day: number; hour: number } {
  const parts = new Map(LONDON.formatToParts(at).map((p) => [p.type, Number(p.value)]));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.get(type) ?? NaN;
  return { year: part("year"), month: part("month"), day: part("day"), hour: part("hour") };
}

/** The UK date of a moment, as YYYY-MM-DD. */
export function ukDay(at: Date): string {
  const { year, month, day } = londonClock(at);
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

/** Midnight at the start of the UK day that `now` falls in. */
export function ukMidnight(now: Date): Date {
  const { year, month, day } = londonClock(now);
  const utcMidnight = new Date(Date.UTC(year, month - 1, day));
  // The clocks change at 01:00 UTC, so what London shows at 00:00 UTC (0 in winter, 1 in summer)
  // is also its offset at that day's midnight, on both clock-change days too.
  return new Date(utcMidnight.getTime() - londonClock(utcMidnight).hour * 3_600_000);
}

/** Whether a record taken at `takenAt` can stand for the figures at `midnight`. */
export function isBaseline(takenAt: string, midnight: Date): boolean {
  const before = midnight.getTime() - Date.parse(takenAt);
  return before >= 0 && before <= BASELINE_WINDOW_MS;
}
