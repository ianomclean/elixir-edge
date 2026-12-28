import { describe, expect, it } from "vitest";
import { isDay, windowEnding } from "../../src/deck-doctor/trend";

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
