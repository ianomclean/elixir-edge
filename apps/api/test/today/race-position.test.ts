import { describe, expect, it } from "vitest";
import { racePosition } from "../../src/today/race-position";

const US = "#PQL00002";
/** Clans given as fame, or fame and finish time; the synced clan is at `ours`. */
const race = (ours: number, ...clans: (number | [number, string])[]) =>
  racePosition(
    clans.map((c, i) => ({
      clanTag: i === ours ? US : `#PQLR0${String(i)}`,
      fame: Array.isArray(c) ? c[0] : c,
      finishTime: Array.isArray(c) ? `2026-12-10T${c[1]}:00.000Z` : null,
    })),
    US,
  );

describe("racePosition (FR-006)", () => {
  it("US1 AS6: 4000 twice behind 5000 is joint 2nd of 5", () => {
    expect(race(1, 5000, 4000, 4000, 3000, 2000)).toEqual({ position: 2, joint: true, clans: 5 });
    expect(race(2, 5000, 4000, 4000, 3000, 2000)).toEqual({ position: 2, joint: true, clans: 5 });
  });

  it("skips the places a joint position takes", () => {
    expect(race(3, 5000, 4000, 4000, 3000, 2000)).toEqual({ position: 4, joint: false, clans: 5 });
  });

  it("doesn't depend on the order the clans are stored in", () => {
    expect(race(0, 3000, 2000, 5000)).toEqual({ position: 2, joint: false, clans: 3 });
  });

  it("US1 AS7: a finished clan ranks above every unfinished one, whatever its fame", () => {
    expect(race(0, 9000, [8000, "09:00"])).toEqual({ position: 2, joint: false, clans: 2 });
    expect(race(1, 9000, [8000, "09:00"])).toEqual({ position: 1, joint: false, clans: 2 });
  });

  it("ranks finished clans by finish time, not fame, and equal times as joint", () => {
    expect(race(0, [9000, "10:00"], [8000, "09:00"])).toMatchObject({ position: 2 });
    expect(race(0, [9000, "09:00"], [8000, "09:00"])).toMatchObject({ position: 1, joint: true });
  });

  it("gives no position while every clan is on 0 fame", () => {
    expect(race(0, 0, 0, 0)).toEqual({ position: null, clans: 3 });
    expect(race(0, 0, 100)).toEqual({ position: 2, joint: false, clans: 2 });
    expect(race(0, 0, [0, "09:00"])).toEqual({ position: 2, joint: false, clans: 2 });
  });

  it("gives nothing when the synced clan isn't in the race", () => {
    expect(race(-1, 100, 200)).toBeNull();
  });
});
