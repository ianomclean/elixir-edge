import { describe, expect, it } from "vitest";
import { decksLeft, isWarPeriod, warDayEnd, type PeriodSnapshot } from "../../src/today/war-day";

/** Snapshots as `"MM-DDTHH:MM"` in December 2026, with their period index. */
const at = (day: string, periodIndex: number | null): PeriodSnapshot => ({
  takenAt: `2026-12-${day.length > 8 ? day : `${day}:03.250`}Z`,
  periodIndex,
});
const end = (...snapshots: PeriodSnapshot[]) => warDayEnd(snapshots).toISOString();

describe("warDayEnd (FR-005)", () => {
  it("US1 AS4: a change seen between 09:45 and 10:00 ends the day at 09:45 the next day", () => {
    expect(end(at("10T09:45", 10), at("10T10:00", 11), at("10T14:00", 11))).toBe(
      "2026-12-11T09:45:00.000Z",
    );
  });

  it("uses the latest change, not an earlier one", () => {
    expect(
      end(
        at("09T09:15", 9),
        at("09T09:30", 10),
        at("10T09:45", 10),
        at("10T10:00", 11),
        at("10T10:15", 11),
      ),
    ).toBe("2026-12-11T09:45:00.000Z");
  });

  it("ignores a change hidden by a gap of over an hour, keeping the last one seen", () => {
    expect(end(at("09T09:30", 9), at("09T09:45", 10), at("10T08:00", 10), at("10T14:00", 11))).toBe(
      "2026-12-11T09:30:00.000Z",
    );
  });

  it("uses a change across exactly one hour, and not across a second more", () => {
    const before = at("10T09:00:00.000", 10);
    expect(end(before, at("10T10:00:00.000", 11))).toBe("2026-12-11T09:00:00.000Z");
    expect(end(before, at("10T10:00:01.000", 11))).toBe("2026-12-11T10:00:00.000Z");
  });

  it("falls back to 10:00 UTC with no change seen", () => {
    expect(end(at("10T12:00", 11))).toBe("2026-12-11T10:00:00.000Z");
    expect(end(at("10T08:00", 11), at("10T08:15", 11))).toBe("2026-12-10T10:00:00.000Z");
  });

  it("doesn't take a missing period index for a change of day", () => {
    expect(end(at("10T08:00", 11), at("10T08:15", null), at("10T08:30", 11))).toBe(
      "2026-12-10T10:00:00.000Z",
    );
    // Nor for the start of a new one: the day was first seen at 09:00.
    expect(end(at("10T09:00", 11), at("10T10:15", null), at("10T10:30", 11))).toBe(
      "2026-12-10T10:00:00.000Z",
    );
  });

  it("counts from when the current day was first seen, so an overdue end stays in the past", () => {
    // The day was first seen on the 9th; its end is the 10th at 09:45, however late it is now.
    expect(end(at("09T09:45", 9), at("09T10:00", 10), at("10T09:30", 10), at("10T13:00", 10))).toBe(
      "2026-12-10T09:45:00.000Z",
    );
  });

  it("gives the next day when the current day was first seen exactly at the change time", () => {
    expect(end(at("10T10:00:00.000", 11))).toBe("2026-12-11T10:00:00.000Z");
  });
});

describe("decksLeft (FR-003)", () => {
  it.each([
    [0, 4],
    [1, 3],
    [4, 0],
    [5, 0],
  ])("%i used leaves %i", (used, left) => {
    expect(decksLeft(used)).toBe(left);
  });
});

describe("isWarPeriod (FR-004)", () => {
  it.each([
    ["warDay", true],
    ["colosseum", true],
    ["somethingNew", true],
    ["training", false],
    ["none", false],
  ])("%s: %s", (type, expected) => {
    expect(isWarPeriod(type)).toBe(expected);
  });
});
