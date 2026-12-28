import { describe, expect, it } from "vitest";
import { isDay, trendOf, windowEnding } from "../../src/deck-doctor/trend";
import { counted } from "../support/doctor";

describe("the 10 UK days ending on a day (FR-009)", () => {
  it("starts 9 days before and ends at the next midnight", () => {
    expect(windowEnding("2026-12-10")).toEqual({
      from: "2026-12-01T00:00:00.000Z",
      before: "2026-12-11T00:00:00.000Z",
    });
  });

  it("follows UK midnight in summer and across both clock changes", () => {
    expect(windowEnding("2026-07-15")).toEqual({
      from: "2026-07-05T23:00:00.000Z",
      before: "2026-07-15T23:00:00.000Z",
    });
    expect(windowEnding("2026-03-29")).toEqual({
      from: "2026-03-20T00:00:00.000Z",
      before: "2026-03-29T23:00:00.000Z",
    });
    expect(windowEnding("2026-10-25")).toEqual({
      from: "2026-10-15T23:00:00.000Z",
      before: "2026-10-26T00:00:00.000Z",
    });
  });

  it.each([
    ["2026-12-10", true],
    ["2028-02-29", true],
    ["2026-02-29", false],
    ["2026-13-01", false],
    ["2026-1-1", false],
    ["x2026-12-10", false],
    ["2026-12-10x", false],
    ["", false],
  ])("knows whether %j is a day", (value, expected) => {
    expect(isDay(value)).toBe(expected);
  });
});

describe("trendOf (FR-009)", () => {
  const now = new Date("2026-12-20T15:00:00.000Z");
  /** `n` battles at noon on a day of December 2026, the first `wins` won. */
  const on = (day: number, n: number, wins = 0) =>
    Array.from({ length: n }, (_, i) =>
      counted({
        time: `2026-12-${String(day).padStart(2, "0")}T12:00:0${String(i)}.000Z`,
        result: i < wins ? "win" : "loss",
      }),
    );

  it("US1 AS8: has a point for each of the last 10 days, a gap below 5 battles", () => {
    // Windows end on 11 to 20 December: the first holds 4 battles, the second 5, the rest 9.
    const points = trendOf([...on(5, 4), ...on(12, 1, 1), ...on(13, 4, 2)], now);
    expect(points.map((p) => p.day)).toEqual([
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ]);
    expect(points[0]).toEqual({ day: "2026-12-11", status: "too_few", battles: 4, needed: 5 });
    expect(points[1]).toEqual({
      day: "2026-12-12",
      status: "ok",
      rate: { battles: 5, wins: 1 },
    });
    // The battles of 5 December are still in the window ending on the 14th, and gone on the 15th.
    expect(points[3]).toMatchObject({ rate: { battles: 9, wins: 3 } });
    expect(points[4]).toMatchObject({ rate: { battles: 5, wins: 3 } });
  });

  it("ends today in the UK, whatever the UTC date", () => {
    const days = trendOf([], new Date("2026-07-15T23:30:00.000Z")).map((p) => p.day);
    expect([days[0], days[9]]).toEqual(["2026-07-07", "2026-07-16"]);
  });

  it("has only gaps without battles", () => {
    expect(trendOf([], now).every((p) => p.status === "too_few" && p.battles === 0)).toBe(true);
  });
});
