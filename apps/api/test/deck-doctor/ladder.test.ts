import { describe, expect, it } from "vitest";
import { chooseLadderDeck, winConditionOf } from "../../src/deck-doctor/ladder";
import { counted, someBattles } from "../support/doctor";

const [A, B] = ["1-2-3-4-5-6-7-8", "1-2-3-4-5-6-7-9"];
/** Newest first, from lists written oldest first. */
const newestFirst = (...battles: ReturnType<typeof someBattles>[]) => battles.flat().toReversed();

describe("chooseLadderDeck (FR-008)", () => {
  it("US1 AS1: takes the deck used most in the last 50 ladder battles", () => {
    // Deck B has more battles in all, but fewer in the last 50.
    const battles = newestFirst(
      someBattles(25, 0, { deck: B }),
      someBattles(30, 0, { deck: A }),
      someBattles(20, 0, { deck: B }),
    );
    expect(chooseLadderDeck(battles)).toEqual({ deck: A, used: 30, of: 50 });
  });

  it("US1 AS2: takes the one played most recently when two tie", () => {
    const mixed = Array.from({ length: 50 }, (_, i) => counted({ deck: i % 2 ? B : A }));
    expect(chooseLadderDeck(mixed.toReversed())?.deck).toBe(B);
    expect(
      chooseLadderDeck(
        mixed
          .slice(0, 49)
          .concat(counted({ deck: A }))
          .toReversed(),
      ),
    ).toEqual({
      deck: A,
      used: 26,
      of: 50,
    });
  });

  it("counts only ladder and Path of Legends battles", () => {
    const battles = newestFirst(
      someBattles(2, 0, { deck: A }),
      someBattles(9, 0, { deck: B, mode: "war" }),
      someBattles(9, 0, { deck: B, mode: "other" }),
    );
    expect(chooseLadderDeck(battles)).toEqual({ deck: A, used: 2, of: 2 });
  });

  it("has none before the first ladder battle", () => {
    expect(chooseLadderDeck([counted({ mode: "war" })])).toBeNull();
    expect(chooseLadderDeck([])).toBeNull();
  });
});

describe("winConditionOf: the card a deck is named after (FR-008)", () => {
  const [HOG, BALLOON, GOLEM, GIANT, KNIGHT] = [26000021, 26000006, 26000009, 26000003, 26000000];
  const costs = new Map([
    [HOG, 4],
    [BALLOON, 5],
    [GIANT, 5],
    [KNIGHT, 3],
  ]);
  const costOf = (id: number) => costs.get(id) ?? null;

  it("is its win condition", () => {
    expect(winConditionOf([KNIGHT, HOG], costOf)).toBe(HOG);
  });

  it("is the dearer of two, then the lower card ID", () => {
    expect(winConditionOf([HOG, BALLOON], costOf)).toBe(BALLOON);
    expect(winConditionOf([BALLOON, HOG], costOf)).toBe(BALLOON);
    expect(winConditionOf([BALLOON, GIANT], costOf)).toBe(GIANT);
    expect(winConditionOf([GIANT, BALLOON], costOf)).toBe(GIANT);
  });

  it("puts one with no known cost last", () => {
    expect(winConditionOf([GOLEM, HOG], costOf)).toBe(HOG);
    expect(winConditionOf([GOLEM], costOf)).toBe(GOLEM);
  });

  it("is none without one", () => {
    expect(winConditionOf([KNIGHT], costOf)).toBeNull();
  });
});
