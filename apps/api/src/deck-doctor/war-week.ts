// When the current war week and war day began (specs/006-deck-doctor-v2 FR-020, FR-022, research.md
// R4). A week is one river race: `periodIndex` counts its days on from race to race, 7 to each. Pure.
import { isWarPeriod, warDayEnd, type PeriodSnapshot } from "../today/war-day";

export interface RaceSnapshot extends PeriodSnapshot {
  periodType: string;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
export const WEEK_MS = 7 * DAY_MS;
/** Of a week's 7 days, the first 3 are for training. */
const TRAINING_DAYS = 3;
/** Monday 5 January 1970 at 10:00 UTC, F3's usual change time: finished races end on Mondays. */
const A_MONDAY = 4 * DAY_MS + 10 * HOUR_MS;

export interface WarWeek {
  /** UTC ISO-8601. */
  start: string;
  /** When today's war day began, or null: a training day, or no race. */
  warDayStart: string | null;
}

const iso = (ms: number) => new Date(ms).toISOString();

/** Takes the clan's snapshots of the last 7 days, oldest first. There may be none. */
export function warWeek(snapshots: readonly RaceSnapshot[], now: Date): WarWeek {
  const latest = snapshots.at(-1);
  const index = latest?.periodIndex ?? null;
  if (!latest || index === null) {
    const start = A_MONDAY + Math.floor((now.getTime() - A_MONDAY) / WEEK_MS) * WEEK_MS;
    return { start: iso(start), warDayStart: null };
  }
  const seenDayStart = warDayEnd(snapshots).getTime() - DAY_MS;
  // Days since then that no snapshot has shown yet.
  const passed = Math.max(0, Math.floor((now.getTime() - seenDayStart) / DAY_MS));
  const dayStart = seenDayStart + passed * DAY_MS;
  const day = (index + passed) % 7;
  const isWarDay = passed === 0 ? isWarPeriod(latest.periodType) : day >= TRAINING_DAYS;
  return { start: iso(dayStart - day * DAY_MS), warDayStart: isWarDay ? iso(dayStart) : null };
}
