import { describe, expect, it } from "vitest";
import { findNemesis, rateCards } from "../../src/deck-doctor/loss-rates";
import * as samples from "../../src/deck-doctor/samples";
import { overview } from "../../src/deck-doctor/views";
import { someBattles } from "../support/doctor";

const [HOG, KNIGHT] = [26000021, 26000000];
const against = (n: number, losses: number, card: number) =>
  someBattles(n, losses, { opponentCards: [card] });

describe("cards you lose to, from 5 battles", () => {
  it("judges a card in 5 battles but not in 4", () => {
    const rates = rateCards([...against(5, 5, HOG), ...against(4, 4, KNIGHT)]);
    expect(rates.judged.map((c) => c.cardId)).toEqual([HOG]);
    expect(rates.unjudged).toEqual({ cards: 1, mostBattles: 4 });
  });

  it("gives the nemesis card by the same rule", () => {
    const rest = against(4, 0, KNIGHT);
    expect(findNemesis([...against(5, 5, HOG), ...rest])).toMatchObject({ cardId: HOG });
    expect(findNemesis([...against(4, 4, HOG), ...rest])).toEqual({ reason: "too_few_battles" });
  });

  it("says that 5 are needed", () => {
    const counted = against(4, 4, HOG);
    const { cardsYouLoseTo } = overview({ played: counted, counted }, new Map());
    expect(cardsYouLoseTo).toEqual({ status: "too_few", battles: 4, needed: 5 });
  });

  it("leaves the other minimum samples alone", () => {
    expect(samples).toMatchObject({
      MIN_MODE_BATTLES: 5,
      MIN_ARCHETYPE_BATTLES: 4,
      MIN_LEVEL_BATTLES: 10,
      MIN_TIME_BATTLES: 20,
      MIN_TIME_RATE_BATTLES: 5,
    });
  });
});
