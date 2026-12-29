import { expect, it } from "vitest";
import { winPercent, winRate } from "../../src/deck-doctor/decks";
import { someBattles } from "../support/doctor";

it("3 wins, 1 loss and 1 draw is 60%, n=5: a draw is a battle but not a win (F4 FR-004)", () => {
  expect(winRate(someBattles(5, 1, {}, 1))).toEqual({ battles: 5, wins: 3 });
  expect(winPercent({ battles: 5, wins: 3 })).toBe(60);
});

it("rounds to a whole percentage", () => {
  expect(winPercent(winRate(someBattles(3, 1)))).toBe(67);
});
