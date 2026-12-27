import { describe, expect, it } from "vitest";
import { ukMidnight } from "../../src/today/uk-time";

const HOUR_MS = 3_600_000;

describe("midnight UK time", () => {
  it.each([
    // [the day, its first moment, the next day's first moment]
    ["the day before clocks go forward", "2026-03-28T00:00:00.000Z", "2026-03-29T00:00:00.000Z"],
    ["the day clocks go forward", "2026-03-29T00:00:00.000Z", "2026-03-29T23:00:00.000Z"],
    ["the day after", "2026-03-29T23:00:00.000Z", "2026-03-30T23:00:00.000Z"],
    ["the day before clocks go back", "2026-10-23T23:00:00.000Z", "2026-10-24T23:00:00.000Z"],
    ["the day clocks go back", "2026-10-24T23:00:00.000Z", "2026-10-26T00:00:00.000Z"],
    ["the day after", "2026-10-26T00:00:00.000Z", "2026-10-27T00:00:00.000Z"],
    ["the day clocks go forward in 2027", "2027-03-28T00:00:00.000Z", "2027-03-28T23:00:00.000Z"],
    ["a summer day", "2026-07-09T23:00:00.000Z", "2026-07-10T23:00:00.000Z"],
    ["a winter day", "2026-12-10T00:00:00.000Z", "2026-12-11T00:00:00.000Z"],
  ])("is the same all through %s", (_name, start, end) => {
    const last = Date.parse(end) - 1;
    for (let at = Date.parse(start); at <= last; at += HOUR_MS / 2) {
      expect(ukMidnight(new Date(at)).toISOString(), new Date(at).toISOString()).toBe(start);
    }
    expect(ukMidnight(new Date(last)).toISOString()).toBe(start);
  });
});
