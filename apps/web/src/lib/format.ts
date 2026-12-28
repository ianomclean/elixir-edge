// Dates and times are always shown in UK time, whatever the device is set to (FR-013).
const timeZone = "Europe/London";
const TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const DAY = new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short" });
const DATE = new Intl.DateTimeFormat("en-GB", { timeZone, dateStyle: "long" });

/** "09:45", or "9 Dec, 09:45" when `at` is not on the same UK day as `now`. */
export function ukTime(at: string, now: Date): string {
  const date = new Date(at);
  const time = TIME.format(date);
  const day = DAY.format(date);
  return day === DAY.format(now) ? time : `${day}, ${time}`;
}

const WEEKDAY = new Intl.DateTimeFormat("en-GB", {
  timeZone,
  weekday: "long",
  day: "numeric",
  month: "long",
});
/** "Thursday 10 December". */
export const ukWeekday = (at: Date): string => WEEKDAY.format(at);

/** A calendar date (YYYY-MM-DD) as "1 December 2026". */
export function ukDate(date: string): string {
  return DATE.format(new Date(`${date}T12:00:00Z`));
}

/** A calendar date (YYYY-MM-DD) as "9 Dec". */
export const ukShortDate = (date: string): string => DAY.format(new Date(`${date}T12:00:00Z`));

export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${String(n)}${suffix}`;
}

export function plural(n: number, one: string, many: string): string {
  return `${String(n)} ${n === 1 ? one : many}`;
}

/** Whole hours and minutes, rounded down: "5h 32m". */
export function timeLeft(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  const parts = [
    ...(hours > 0 ? [`${String(hours)}h`] : []),
    ...(minutes % 60 > 0 ? [`${String(minutes % 60)}m`] : []),
  ];
  return parts.join(" ") || "less than a minute";
}

/** The UK date of a moment as "1 December 2026". */
export const ukLongDate = (at: string): string => DATE.format(new Date(at));

/** "9 December 2026, 21:30" in UK time. */
export const ukDateTime = (at: string): string => `${ukLongDate(at)}, ${TIME.format(new Date(at))}`;
