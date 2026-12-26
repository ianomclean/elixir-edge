// When a panel is out of date (FR-011): its data is older than its job's alert window.

/** Battles, profile, race and UK rank. */
export const SYNC_WINDOW_MS = 2 * 3_600_000;
export const NEWS_WINDOW_MS = 72 * 3_600_000;

export function isStale(fetchedAt: string, now: Date, windowMs: number): boolean {
  return now.getTime() - Date.parse(fetchedAt) > windowMs;
}
