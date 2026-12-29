import { describe, expect, it } from "vitest";
import { warWeek, type RaceSnapshot } from "../../src/deck-doctor/war-week";

/** A snapshot in December 2026, as "DDTHH:MM". */
const at = (time: string, periodIndex: number | null, periodType = "warDay"): RaceSnapshot => ({
  takenAt: `2026-12-${time}:00.000Z`,
  periodIndex,
  periodType,
});
const now = (time: string) => new Date(`2026-12-${time}:00.000Z`);

describe("the war week (FR-020)", () => {
  it("starts as many days before today's war day as the index is into its 7", () => {
    // Thursday 10 December: the change to day 32 = 4 × 7 + 4 was seen after 09:45.
    const seen = [at("10T09:45", 31), at("10T10:00", 32)];
    expect(warWeek(seen, now("10T14:00"))).toEqual({
      start: "2026-12-06T09:45:00.000Z",
      warDayStart: "2026-12-10T09:45:00.000Z",
    });
  });

  it("starts today on its first training day, with no war day", () => {
    const seen = [at("07T09:45", 6), at("07T10:00", 7, "training")];
    expect(warWeek(seen, now("07T14:00"))).toEqual({
      start: "2026-12-07T09:45:00.000Z",
      warDayStart: null,
    });
  });

  it("goes on counting days when no snapshot shows them", () => {
    const seen = [at("08T09:45", 7, "training"), at("08T10:00", 8, "training")];
    // Day 2 of training, then the first war day, then the next week's first day.
    expect(warWeek(seen, now("09T10:00")).warDayStart).toBeNull();
    expect(warWeek(seen, now("10T09:44")).warDayStart).toBeNull();
    expect(warWeek(seen, now("10T09:45"))).toEqual({
      start: "2026-12-07T09:45:00.000Z",
      warDayStart: "2026-12-10T09:45:00.000Z",
    });
    expect(warWeek(seen, now("14T09:44")).start).toBe("2026-12-07T09:45:00.000Z");
    expect(warWeek(seen, now("14T09:45"))).toEqual({
      start: "2026-12-14T09:45:00.000Z",
      warDayStart: null,
    });
  });

  it("starts on the latest Monday at 10:00 UTC with no index", () => {
    const monday = { start: "2026-12-07T10:00:00.000Z", warDayStart: null };
    expect(warWeek([], now("10T14:00"))).toEqual(monday);
    expect(warWeek([], now("07T10:00"))).toEqual(monday);
    expect(warWeek([], now("14T09:59"))).toEqual(monday);
    expect(warWeek([at("10T14:00", null, "none")], now("10T14:05"))).toEqual(monday);
  });

  it("goes by the latest snapshot's type for a colosseum day", () => {
    const seen = [at("10T09:45", 31, "colosseum"), at("10T10:00", 32, "colosseum")];
    expect(warWeek(seen, now("10T14:00")).warDayStart).toBe("2026-12-10T09:45:00.000Z");
  });
});
