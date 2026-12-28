import { describe, expect, it } from "vitest";
import { gameLevel, topLevelOf } from "../../src/deck-doctor/card-levels";

describe("levels on the game's scale (FR-011)", () => {
  it("shows 1 level below a card's own maximum as 1 below the game's highest", () => {
    expect(gameLevel({ level: 15, maxLevel: 16 }, 16)).toBe(15);
    expect(gameLevel({ level: 7, maxLevel: 8 }, 16)).toBe(15);
    expect(gameLevel({ level: 11, maxLevel: 11 }, 16)).toBe(16);
  });

  it("takes the highest maximum of every card known", () => {
    expect(topLevelOf([{ level: 1, maxLevel: 8 }], [{ level: 2, maxLevel: 16 }], [])).toBe(16);
    expect(topLevelOf([])).toBe(0);
  });
});
