import { describe, expect, it } from "vitest";
import { averageGap, compareLevels, levelGroup } from "../../src/deck-doctor/levels";
import { deckView } from "../../src/deck-doctor/views";
import { counted, doctorData, someBattles } from "../support/doctor";

describe("levelGroup (FR-011)", () => {
  it("US5 AS3: 0.5 is under or over; 0.375 and equal are even", () => {
    // Eighths of a level: 0.5 is 4, 0.375 is 3.
    expect([-4, -3, 0, 3, 4].map((levelGap) => levelGroup({ levelGap }))).toEqual([
      "under",
      "even",
      "even",
      "even",
      "over",
    ]);
  });
});

describe("compareLevels", () => {
  it("US5 AS1: needs 10 battles", () => {
    expect(compareLevels(someBattles(9, 0))).toEqual({
      status: "too_few",
      battles: 9,
      needed: 10,
    });
    expect(compareLevels(someBattles(10, 0))).toMatchObject({ status: "ok", battles: 10 });
  });

  it("US5 AS2: counts wins and losses under-levelled and over-levelled", () => {
    const battles = [...someBattles(6, 4, { levelGap: -8 }), ...someBattles(4, 1, { levelGap: 8 })];
    expect(compareLevels(battles)).toEqual({
      status: "ok",
      battles: 10,
      totalGap: -16,
      groups: [
        { group: "under", wins: 2, losses: 4, draws: 0, battles: 6 },
        { group: "even", wins: 0, losses: 0, draws: 0, battles: 0 },
        { group: "over", wins: 3, losses: 1, draws: 0, battles: 4 },
      ],
    });
  });

  it("counts draws on their own", () => {
    const levels = compareLevels(someBattles(10, 3, {}, 2));
    expect(levels).toMatchObject({ groups: [{}, { wins: 5, losses: 3, draws: 2 }, {}] });
  });

  it("averages over 8 cards", () => {
    expect(averageGap(-16, 10)).toBe(-0.2);
  });
});

describe("the levels panel", () => {
  it("names each claim, in a deck's own view too", () => {
    const deck = "1-2-3-4-5-6-7-8";
    const battles = [...someBattles(10, 5, { deck, levelGap: -8 }), counted({ deck: "x" })];
    expect(deckView(doctorData(battles), deck)?.levels).toMatchObject({
      status: "ok",
      battles: 10,
      claim: "battles",
      averageGap: -1,
      groups: [
        { group: "under", battles: 10, claim: "level:under" },
        { group: "even", claim: "level:even" },
        { group: "over", claim: "level:over" },
      ],
    });
  });

  it("sends no difference below the minimum (FR-006)", () => {
    const deck = "1-2-3-4-5-6-7-8";
    expect(deckView(doctorData(someBattles(9, 5, { levelGap: -8 })), deck)?.levels).toEqual({
      status: "too_few",
      battles: 9,
      needed: 10,
    });
  });
});
