import { describe, expect, it } from "vitest";
import { fameToNextClan, racePosition, type RacingClan } from "../../src/today/race-position";

const US = "#PQL00002";
/** Clans given as fame, or fame and the hour they finished; ours is at `ours`. */
const clans = (ours: number, ...given: (number | [number, string])[]): RacingClan[] =>
  given.map((c, i) => ({
    clanTag: i === ours ? US : `#PQLR0${String(i)}`,
    fame: Array.isArray(c) ? c[0] : c,
    finishTime: Array.isArray(c) ? `2026-12-10T${c[1]}:00.000Z` : null,
  }));
const gap = (ours: number, ...given: (number | [number, string])[]) =>
  fameToNextClan(clans(ours, ...given), US);

describe("fameToNextClan", () => {
  it("is the gap to the nearest clan ahead, whatever the order", () => {
    expect(gap(0, 3000, 9000, 3400, 5000, 1000)).toBe(400);
    expect(gap(4, 9000, 5000, 3400, 1000, 3000)).toBe(400);
  });

  it("skips clans level with ours", () => {
    expect(gap(1, 5000, 4000, 4000, 3000)).toBe(1000);
  });

  it("skips clans that have finished, even with less fame or a small lead", () => {
    expect(gap(0, 3000, [3100, "09:00"], 5000)).toBe(2000);
    expect(gap(0, 3000, [2000, "09:00"], 5000)).toBe(2000);
  });

  it("works for a clan on 0 fame", () => {
    expect(gap(0, 0, 250, 100)).toBe(100);
  });

  it.each([
    ["ours is not in the race", gap(-1, 100, 200)],
    ["ours is first", gap(0, 5000, 4000)],
    ["ours is joint first", gap(0, 5000, 5000)],
    ["nobody has moved", gap(0, 0, 0, 0)],
    ["ours has finished second", gap(0, [9000, "10:00"], [9500, "09:00"], 9900)],
    ["every clan ahead has finished", gap(0, 3000, [9000, "09:00"], 2000)],
    ["there are no clans", fameToNextClan([], US)],
  ])("is null when %s", (_name, result) => {
    expect(result).toBeNull();
  });

  it("leaves racePosition as it was", () => {
    expect(racePosition(clans(1, 5000, 4000, 4000), US)).toEqual({
      position: 2,
      joint: true,
      clans: 3,
    });
  });
});
