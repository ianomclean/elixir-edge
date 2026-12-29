import { describe, expect, it } from "vitest";
import {
  cardsAboveOverall,
  findNemesis,
  isWellAbove,
  isOneDeckBattle,
  lossPercent,
  rateCards,
  type OneDeckBattle,
  type RecordedBattle,
} from "../../src/deck-doctor/loss-rates";
import { MIN_CARD_BATTLES, tooFew } from "../../src/deck-doctor/samples";

const KNIGHT = 26000000;
const MEGA_KNIGHT = 26000055;
const HOG = 26000021;

/** `n` battles of which `losses` were lost, each against these cards. */
const battles = (n: number, losses: number, ...cards: number[]): OneDeckBattle[] =>
  Array.from({ length: n }, (_, i) => ({
    result: i < losses ? "loss" : "win",
    opponentCards: cards,
  }));

describe("findNemesis (FR-010)", () => {
  it("US3 AS1: 8 battles with Mega Knight, 6 lost, against 10 of 20 overall", () => {
    const played = [...battles(8, 6, MEGA_KNIGHT), ...battles(8, 3, KNIGHT), ...battles(4, 1, HOG)];
    const nemesis = findNemesis(played);
    expect(nemesis).toEqual({
      cardId: MEGA_KNIGHT,
      card: { battles: 8, losses: 6 },
      overall: { battles: 20, losses: 10 },
    });
    if ("reason" in nemesis) throw new Error("no nemesis");
    expect(lossPercent(nemesis.card)).toBe(75);
    expect(lossPercent(nemesis.overall)).toBe(50);
  });

  it("US3 AS2: a card in 5 battles, all lost, is not considered", () => {
    const played = [...battles(5, 5, HOG), ...battles(6, 3, KNIGHT), ...battles(10, 0)];
    expect(findNemesis(played)).toMatchObject({ cardId: KNIGHT });
    expect(MIN_CARD_BATTLES).toBe(6);
  });

  it("US3 AS3: says when no card is in 6 battles, and when none is above the overall rate", () => {
    expect(findNemesis([])).toEqual({ reason: "too_few_battles" });
    expect(findNemesis([...battles(5, 5, HOG), ...battles(5, 5, KNIGHT)])).toEqual({
      reason: "too_few_battles",
    });
    // The only card is in every battle, so its rate is the overall rate.
    expect(findNemesis(battles(6, 6, HOG))).toEqual({ reason: "none_above_overall" });
    expect(findNemesis([...battles(6, 1, HOG), ...battles(4, 4)])).toEqual({
      reason: "none_above_overall",
    });
  });

  it("breaks a tie by more battles, then by the lower card ID", () => {
    const rest = battles(20, 2);
    // Both lost two thirds of the time: 4 of 6 and 6 of 9.
    expect(findNemesis([...battles(6, 4, KNIGHT), ...battles(9, 6, HOG), ...rest])).toMatchObject({
      cardId: HOG,
    });
    expect(findNemesis([...battles(9, 6, HOG), ...battles(6, 4, KNIGHT), ...rest])).toMatchObject({
      cardId: HOG,
    });
    expect(findNemesis([...battles(6, 4, HOG, KNIGHT), ...rest])).toMatchObject({ cardId: KNIGHT });
    expect(findNemesis([...battles(6, 4, KNIGHT, HOG), ...rest])).toMatchObject({ cardId: KNIGHT });
  });

  it("prefers a higher loss rate to more battles", () => {
    expect(
      findNemesis([...battles(20, 12, KNIGHT), ...battles(6, 5, HOG), ...battles(20, 0)]),
    ).toMatchObject({ cardId: HOG });
  });

  it("counts a draw as a battle but not a loss", () => {
    const draws = battles(3, 0, HOG).map((b) => ({ ...b, result: "draw" as const }));
    expect(findNemesis([...battles(3, 3, HOG), ...draws, ...battles(4, 0)])).toMatchObject({
      card: { battles: 6, losses: 3 },
      overall: { battles: 10, losses: 3 },
    });
  });

  it("counts a card once per battle, even if a deck holds it twice", () => {
    expect(findNemesis([...battles(6, 5, HOG, HOG), ...battles(6, 0)])).toMatchObject({
      card: { battles: 6, losses: 5 },
    });
  });
});

describe("isOneDeckBattle (FR-010)", () => {
  const deck = [1, 2, 3, 4, 5, 6, 7, 8];
  const battle: RecordedBattle = { type: "PvP", ownerDecks: [deck], opponentDecks: [deck] };

  it.each<[string, Partial<RecordedBattle>, boolean]>([
    ["1v1 ladder", {}, true],
    ["Path of Legends", { type: "pathOfLegend" }, true],
    ["1v1 river race", { type: "riverRacePvP" }, true],
    ["2v2", { ownerDecks: [deck, deck], opponentDecks: [deck, deck] }, false],
    ["one against two", { opponentDecks: [deck, deck] }, false],
    ["two against one", { ownerDecks: [deck, deck] }, false],
    ["a missing opponent", { opponentDecks: [] }, false],
    ["a duel", { type: "riverRaceDuel" }, false],
    ["a Colosseum duel", { type: "riverRaceDuelColosseum" }, false],
    ["a boat battle", { type: "boatBattle" }, false],
    ["three decks a side, whatever the type", { ownerDecks: [[...deck, ...deck, ...deck]] }, false],
    ["a boat's defences, whatever the type", { opponentDecks: [[...deck, 9, 10, 11, 12]] }, false],
  ])("US3 AS4: %s", (_name, change, expected) => {
    expect(isOneDeckBattle({ ...battle, ...change })).toBe(expected);
  });
});

describe("lossPercent", () => {
  it("rounds to a whole number", () => {
    expect(lossPercent({ battles: 3, losses: 1 })).toBe(33);
    expect(lossPercent({ battles: 3, losses: 2 })).toBe(67);
    expect(lossPercent({ battles: 8, losses: 1 })).toBe(13);
  });
});

describe("cards you lose to (specs/004-deck-doctor FR-008)", () => {
  const above = (...played: OneDeckBattle[][]) => cardsAboveOverall(rateCards(played.flat()));

  it("US2 AS1: Mega Knight in 14 of 50 battles, 10 lost, against 24 lost overall", () => {
    const played = [...battles(14, 10, MEGA_KNIGHT), ...battles(36, 14)];
    const rates = rateCards(played);
    expect(cardsAboveOverall(rates)).toEqual([
      { cardId: MEGA_KNIGHT, card: { battles: 14, losses: 10 } },
    ]);
    expect(rates.overall).toEqual({ battles: 50, losses: 24 });
    expect(lossPercent({ battles: 14, losses: 10 })).toBe(71);
    expect(lossPercent(rates.overall)).toBe(48);
  });

  it("US2 AS2: judges a card in 6 battles but not in 5, and counts those it doesn't", () => {
    const rates = rateCards([
      ...battles(5, 5, HOG),
      ...battles(3, 3, KNIGHT),
      ...battles(6, 6, MEGA_KNIGHT),
      ...battles(9, 0),
    ]);
    expect(rates.judged.map((c) => c.cardId)).toEqual([MEGA_KNIGHT]);
    expect(rates.unjudged).toEqual({ cards: 2, mostBattles: 5 });
    expect(rateCards([]).unjudged).toEqual({ cards: 0, mostBattles: 0 });
  });

  it("US2 AS3: puts the furthest above the overall rate first, before rounding", () => {
    // 2/3 (66.67%) and 69/103 (66.99%) both show as 67%.
    const list = above(battles(6, 4, HOG), battles(103, 69, KNIGHT), battles(100, 10));
    expect(list.map((c) => c.cardId)).toEqual([KNIGHT, HOG]);
    expect(list.map((c) => lossPercent(c.card))).toEqual([67, 67]);
  });

  it("breaks a tie by more battles, then the lower card ID", () => {
    const rest = battles(30, 0);
    expect(
      above(battles(6, 4, KNIGHT), battles(9, 6, MEGA_KNIGHT), rest).map((c) => c.cardId),
    ).toEqual([MEGA_KNIGHT, KNIGHT]);
    expect(above(battles(6, 4, HOG, KNIGHT), rest).map((c) => c.cardId)).toEqual([KNIGHT, HOG]);
  });

  it("lists nothing when every battle was lost, or every one won", () => {
    expect(above(battles(8, 8, HOG), battles(4, 4))).toEqual([]);
    expect(above(battles(8, 0, HOG), battles(4, 0))).toEqual([]);
  });
});

describe("tooFew (FR-006)", () => {
  it("says how many battles there are and how many are needed, and no rate", () => {
    expect(tooFew(4, 5)).toEqual({ status: "too_few", battles: 4, needed: 5 });
  });
});

it("isWellAbove: exactly 10 points is, just below isn't, before rounding (F4b FR-013)", () => {
  expect(isWellAbove({ battles: 10, losses: 6 }, { battles: 20, losses: 10 })).toBe(true);
  expect(isWellAbove({ battles: 100, losses: 60 }, { battles: 1000, losses: 501 })).toBe(false);
  expect(isWellAbove({ battles: 10, losses: 10 }, { battles: 20, losses: 20 })).toBe(false);
});
