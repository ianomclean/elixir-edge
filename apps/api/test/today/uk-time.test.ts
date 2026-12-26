import { describe, expect, it } from "vitest";
import { BASELINE_WINDOW_MS, isBaseline, ukMidnight } from "../../src/today/uk-time";

const midnight = (now: string) => ukMidnight(new Date(now)).toISOString();

describe("ukMidnight (FR-013)", () => {
  it.each([
    ["winter, midday", "2026-12-10T12:00:00.000Z", "2026-12-10T00:00:00.000Z"],
    ["winter, at midnight", "2026-12-10T00:00:00.000Z", "2026-12-10T00:00:00.000Z"],
    ["winter, just before midnight", "2026-12-09T23:59:59.999Z", "2026-12-09T00:00:00.000Z"],
    ["summer, midday", "2026-07-10T12:00:00.000Z", "2026-07-09T23:00:00.000Z"],
    ["summer, 00:30 UK time", "2026-07-09T23:30:00.000Z", "2026-07-09T23:00:00.000Z"],
    ["summer, 23:59 UK time", "2026-07-09T22:59:00.000Z", "2026-07-08T23:00:00.000Z"],
    // Clocks go forward at 01:00 UTC on 29 March 2026: a 23-hour day.
    ["the day clocks go forward, before", "2026-03-29T00:30:00.000Z", "2026-03-29T00:00:00.000Z"],
    ["the day clocks go forward, after", "2026-03-29T12:00:00.000Z", "2026-03-29T00:00:00.000Z"],
    ["the day after clocks go forward", "2026-03-29T23:00:00.000Z", "2026-03-29T23:00:00.000Z"],
    // Clocks go back at 01:00 UTC on 25 October 2026: a 25-hour day.
    ["the day clocks go back, before", "2026-10-25T00:30:00.000Z", "2026-10-24T23:00:00.000Z"],
    ["the day clocks go back, after", "2026-10-25T23:30:00.000Z", "2026-10-24T23:00:00.000Z"],
    ["the day after clocks go back", "2026-10-26T00:00:00.000Z", "2026-10-26T00:00:00.000Z"],
    ["new year", "2027-01-01T00:10:00.000Z", "2027-01-01T00:00:00.000Z"],
  ])("%s", (_name, now, expected) => {
    expect(midnight(now)).toBe(expected);
  });
});

describe("isBaseline (FR-007, FR-012)", () => {
  const at = new Date("2026-07-09T23:00:00.000Z");
  it.each([
    ["at midnight", "2026-07-09T23:00:00.000Z", true],
    ["15 minutes before", "2026-07-09T22:45:00.000Z", true],
    ["exactly 2 hours before", "2026-07-09T21:00:00.000Z", true],
    ["just over 2 hours before", "2026-07-09T20:59:59.999Z", false],
    ["after midnight", "2026-07-09T23:00:00.001Z", false],
  ])("%s", (_name, takenAt, expected) => {
    expect(isBaseline(takenAt, at)).toBe(expected);
  });

  it("looks back 2 hours", () => {
    expect(BASELINE_WINDOW_MS).toBe(7_200_000);
  });
});
