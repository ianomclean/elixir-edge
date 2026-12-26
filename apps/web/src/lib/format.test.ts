import { afterEach, describe, expect, it, vi } from "vitest";
import { ordinal, plural, timeLeft, ukDate, ukTime } from "./format";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("ukTime (FR-013)", () => {
  it.each([
    ["winter", "2026-12-10T09:45:00.000Z", "2026-12-10T12:00:00.000Z", "09:45"],
    [
      "summer: an hour ahead of UTC",
      "2026-07-10T09:45:00.000Z",
      "2026-07-10T12:00:00.000Z",
      "10:45",
    ],
    [
      "another UK day: with its date",
      "2026-12-09T23:59:00.000Z",
      "2026-12-10T12:00:00.000Z",
      "9 Dec, 23:59",
    ],
    [
      "same UK day, different UTC days",
      "2026-07-09T23:30:00.000Z",
      "2026-07-10T12:00:00.000Z",
      "00:30",
    ],
  ])("%s", (_name, at, now, expected) => {
    expect(ukTime(at, new Date(now))).toBe(expected);
  });

  it.each(["America/New_York", "Asia/Tokyo"])("ignores the device's time zone (%s)", (zone) => {
    vi.stubEnv("TZ", zone);
    expect(ukTime("2026-07-10T09:45:00.000Z", new Date("2026-07-10T12:00:00.000Z"))).toBe("10:45");
    expect(ukDate("2026-12-01")).toBe("1 December 2026");
  });
});

describe("words and numbers", () => {
  it.each([
    [1, "1st"],
    [2, "2nd"],
    [3, "3rd"],
    [4, "4th"],
    [11, "11th"],
    [12, "12th"],
    [13, "13th"],
    [21, "21st"],
    [102, "102nd"],
    [111, "111th"],
    [119, "119th"],
  ])("ordinal(%i) is %s", (n, expected) => {
    expect(ordinal(n)).toBe(expected);
  });

  it("uses the singular only for 1", () => {
    expect([0, 1, 2].map((n) => plural(n, "win", "wins"))).toEqual(["0 wins", "1 win", "2 wins"]);
  });

  it.each([
    [0, "less than a minute"],
    [59_999, "less than a minute"],
    [60_000, "1 min"],
    [3_599_999, "59 min"],
    [3_600_000, "1 h"],
    [19_920_000, "5 h 32 min"],
  ])("timeLeft(%i) is %s", (ms, expected) => {
    expect(timeLeft(ms)).toBe(expected);
  });
});
