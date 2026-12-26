import { describe, expect, it } from "vitest";
import { modeRates, winPercent, winRate } from "../../src/deck-doctor/decks";
import { deckView } from "../../src/deck-doctor/views";
import { someBattles } from "../support/doctor";

const cards = new Map([[1, { name: "Knight", elixirCost: 3 }]]);

describe("win rate by mode (FR-007)", () => {
  it("US1 AS3: 3 wins, 1 loss and 1 draw in ladder is 60%, n=5", () => {
    const [ladder] = modeRates(someBattles(5, 1, {}, 1));
    expect(ladder).toEqual({ mode: "ladder_pol", status: "ok", rate: { battles: 5, wins: 3 } });
    expect(winPercent({ battles: 5, wins: 3 })).toBe(60);
  });

  it("US1 AS4: with 4 war and 5 ladder battles, shows ladder and says war needs 5", () => {
    const rates = modeRates([...someBattles(4, 0, { mode: "war" }), ...someBattles(5, 5)]);
    expect(rates).toEqual([
      { mode: "ladder_pol", status: "ok", rate: { battles: 5, wins: 0 } },
      { mode: "war", status: "too_few", battles: 4, needed: 5 },
      { mode: "other", status: "too_few", battles: 0, needed: 5 },
    ]);
  });

  it("counts every other mode as other", () => {
    expect(modeRates(someBattles(5, 2, { mode: "other" }))[2]).toMatchObject({
      status: "ok",
      rate: { battles: 5, wins: 3 },
    });
  });

  it("rounds to a whole percentage", () => {
    expect(winPercent(winRate(someBattles(3, 1)))).toBe(67);
  });
});

describe("deckView", () => {
  const mine = someBattles(5, 1, { deck: "1-2-3-4-5-6-7-8" });
  const others = someBattles(5, 5, { deck: "1e-2-3-4-5-6-7-8" });
  const battles = { played: [...others, ...mine], counted: [...others, ...mine] };

  it("counts only the deck's own battles, each rate naming its claim", () => {
    const view = deckView(battles, cards, "1-2-3-4-5-6-7-8");
    expect(view?.range.battles).toBe(5);
    expect(view?.cards[0]).toEqual({ id: 1, name: "Knight", slot: null });
    expect(view?.modes[0]).toEqual({
      mode: "ladder_pol",
      status: "ok",
      winPercent: 80,
      battles: 5,
      claim: "mode:ladder_pol",
    });
    expect(view?.modes[1]).toEqual({ mode: "war", status: "too_few", battles: 0, needed: 5 });
  });

  it("is null for a deck the owner never played", () => {
    expect(deckView(battles, cards, "1h-2-3-4-5-6-7-8")).toBeNull();
    expect(deckView(battles, cards, "x")).toBeNull();
  });
});
