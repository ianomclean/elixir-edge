import { describe, expect, it } from "vitest";
import { isStale, NEWS_WINDOW_MS, SYNC_WINDOW_MS } from "../../src/today/freshness";

const NOW = new Date("2026-12-10T12:00:00.000Z");

describe("isStale (FR-011)", () => {
  it.each([
    ["battles, profile, race, rank: fresh", "2026-12-10T11:45:00.000Z", SYNC_WINDOW_MS, false],
    ["exactly 2 hours", "2026-12-10T10:00:00.000Z", SYNC_WINDOW_MS, false],
    ["just over 2 hours", "2026-12-10T09:59:59.999Z", SYNC_WINDOW_MS, true],
    ["news: 2 hours", "2026-12-10T09:59:59.999Z", NEWS_WINDOW_MS, false],
    ["news: exactly 3 days", "2026-12-07T12:00:00.000Z", NEWS_WINDOW_MS, false],
    ["news: just over 3 days", "2026-12-07T11:59:59.999Z", NEWS_WINDOW_MS, true],
  ])("%s", (_name, fetchedAt, windowMs, expected) => {
    expect(isStale(fetchedAt, NOW, windowMs)).toBe(expected);
  });
});
