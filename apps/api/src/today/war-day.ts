// War decks left and when the war day ends (specs/003-today-screen FR-003 to FR-005, research.md
// R3). The API gives no end time, so it is worked out from when the period index last changed.

export interface PeriodSnapshot {
  takenAt: string;
  periodIndex: number | null;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const MINUTE_MS = 60_000;
/** Used when no change of day has been seen: 10:00 UTC. */
const DEFAULT_CHANGE_MS = 10 * HOUR_MS;
/** Two snapshots further apart than this don't show when the day changed. */
const MAX_GAP_MS = HOUR_MS;
export const WAR_DECKS_PER_DAY = 4;

/** Whether a race period is one with war battles: any but training and no race. */
export function isWarPeriod(periodType: string): boolean {
  return periodType !== "training" && periodType !== "none";
}

export function decksLeft(usedToday: number): number {
  return Math.max(0, WAR_DECKS_PER_DAY - usedToday);
}

/** Whether a snapshot is known to be of another day. A missing index says nothing. */
const isOtherDay = (snapshot: PeriodSnapshot, periodIndex: number | null | undefined) =>
  snapshot.periodIndex !== null && periodIndex !== null && snapshot.periodIndex !== periodIndex;

/** The time of day (ms after 00:00 UTC, whole minutes) the war day changes at. */
function changeTimeOfDay(snapshots: readonly PeriodSnapshot[]): number {
  let change = DEFAULT_CHANGE_MS;
  snapshots.forEach((later, i) => {
    const earlier = snapshots[i - 1];
    if (!earlier || !isOtherDay(earlier, later.periodIndex)) return;
    const from = Date.parse(earlier.takenAt);
    if (Date.parse(later.takenAt) - from > MAX_GAP_MS) return;
    // The earlier snapshot's time, so the shown end is never later than the real one.
    change = Math.floor((from % DAY_MS) / MINUTE_MS) * MINUTE_MS;
  });
  return change;
}

/**
 * About when the current war day ends: the first change time after the day was first seen. May be
 * in the past, when no snapshot of the next day has arrived. Takes the clan's snapshots of the last
 * 7 days, oldest first; at least one.
 */
export function warDayEnd(snapshots: readonly PeriodSnapshot[]): Date {
  const current = snapshots.at(-1)?.periodIndex;
  const previousDay = snapshots.findLastIndex((s) => isOtherDay(s, current));
  const firstSeen = Date.parse(snapshots[previousDay + 1]?.takenAt ?? "");
  const end = Math.floor(firstSeen / DAY_MS) * DAY_MS + changeTimeOfDay(snapshots);
  return new Date(end > firstSeen ? end : end + DAY_MS);
}
