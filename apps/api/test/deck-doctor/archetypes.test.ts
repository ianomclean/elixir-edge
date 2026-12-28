import { describe, expect, it } from "vitest";
import { isAgainst, rateArchetypes } from "../../src/deck-doctor/archetypes";
import { deckView, overview } from "../../src/deck-doctor/views";
import { doctorData, someBattles, storedCard } from "../support/doctor";

const [HOG, GOLEM, MINER, KNIGHT] = [26000021, 26000009, 26000032, 26000000];
const against = (n: number, losses: number, ...opponentCards: number[]) =>
  someBattles(n, losses, { opponentCards });
const cards = new Map([[HOG, storedCard("Hog Rider", 4)]]);

describe("rateArchetypes (FR-009)", () => {
  it("US2 AS4: judges 4 battles against Hog Rider but not 3 against Golem", () => {
    expect(rateArchetypes([...against(4, 1, HOG), ...against(3, 3, GOLEM)])).toEqual({
      judged: [{ archetype: HOG, rate: { battles: 4, wins: 3 } }],
      unjudged: [{ archetype: GOLEM, battles: 3 }],
    });
  });

  it("US2 AS5: counts a deck with two win conditions once for each", () => {
    const { judged } = rateArchetypes(against(4, 4, HOG, MINER, KNIGHT));
    expect(judged).toEqual([
      { archetype: HOG, rate: { battles: 4, wins: 0 } },
      { archetype: MINER, rate: { battles: 4, wins: 0 } },
    ]);
  });

  it("groups decks with no listed win condition, with the same minimum", () => {
    expect(rateArchetypes(against(4, 0, KNIGHT)).judged).toEqual([
      { archetype: null, rate: { battles: 4, wins: 4 } },
    ]);
    expect(rateArchetypes(against(3, 0, KNIGHT)).unjudged).toEqual([
      { archetype: null, battles: 3 },
    ]);
  });

  it("puts the lowest win rate first, before rounding, then more battles, then the lower ID", () => {
    const order = (...groups: ReturnType<typeof against>[]) =>
      rateArchetypes(groups.flat()).judged.map((a) => a.archetype);
    // 199/299 (66.56%) and 2/3 (66.67%) both round to 67%.
    expect(order(against(6, 2, HOG), against(299, 100, MINER))).toEqual([MINER, HOG]);
    expect(order(against(4, 2, GOLEM), against(8, 4, MINER))).toEqual([MINER, GOLEM]);
    expect(order(against(4, 2, KNIGHT), against(4, 2, HOG), against(4, 2, GOLEM))).toEqual([
      GOLEM,
      HOG,
      null,
    ]);
  });

  it("puts the unjudged one nearest its minimum first", () => {
    expect(
      rateArchetypes([...against(1, 0, GOLEM), ...against(3, 0, HOG)]).unjudged.map(
        (a) => a.archetype,
      ),
    ).toEqual([HOG, GOLEM]);
  });

  it("finds nothing in no battles", () => {
    expect(rateArchetypes([])).toEqual({ judged: [], unjudged: [] });
  });
});

describe("isAgainst", () => {
  it("matches a win condition, or none", () => {
    expect(isAgainst({ opponentCards: [HOG, KNIGHT] }, HOG)).toBe(true);
    expect(isAgainst({ opponentCards: [HOG, KNIGHT] }, GOLEM)).toBe(false);
    expect(isAgainst({ opponentCards: [HOG, KNIGHT] }, null)).toBe(false);
    expect(isAgainst({ opponentCards: [KNIGHT] }, null)).toBe(true);
  });
});

describe("the matchup panels", () => {
  const view = (counted: ReturnType<typeof against>) =>
    overview({ played: counted, counted }, cards);

  it("name each card and claim, with an unknown name as null", () => {
    const { cardsYouLoseTo, archetypes } = view([...against(6, 5, HOG), ...against(6, 1, GOLEM)]);
    expect(cardsYouLoseTo).toEqual({
      status: "ok",
      overall: { lossPercent: 50, battles: 12, claim: "battles" },
      cards: [
        {
          card: { id: HOG, name: "Hog Rider" },
          lossPercent: 83,
          battles: 6,
          claim: `card:${String(HOG)}`,
        },
      ],
      unjudged: { cards: 0, mostBattles: 0, needed: 6 },
    });
    expect(archetypes).toEqual([
      {
        status: "ok",
        archetype: { id: HOG, name: "Hog Rider" },
        winPercent: 17,
        battles: 6,
        claim: `archetype:${String(HOG)}`,
      },
      {
        status: "ok",
        archetype: { id: GOLEM, name: null },
        winPercent: 83,
        battles: 6,
        claim: `archetype:${String(GOLEM)}`,
      },
    ]);
  });

  it("send no rate below the minimum (FR-006)", () => {
    const { cardsYouLoseTo, archetypes } = view([
      ...against(3, 3, HOG, KNIGHT),
      ...against(2, 2, KNIGHT),
    ]);
    expect(cardsYouLoseTo).toEqual({ status: "too_few", battles: 5, needed: 6 });
    expect(archetypes).toEqual([
      { archetype: { id: HOG, name: "Hog Rider" }, status: "too_few", battles: 3, needed: 4 },
      { archetype: null, status: "too_few", battles: 2, needed: 4 },
    ]);
  });

  it("claim decks with no listed win condition by name", () => {
    expect(view(against(4, 0, KNIGHT)).archetypes[0]).toMatchObject({ claim: "archetype:none" });
  });

  it("list at most 10 cards (FR-008)", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => 100 + i);
    const { cardsYouLoseTo } = view([...against(6, 6, ...eleven), ...against(6, 0, KNIGHT)]);
    if (cardsYouLoseTo.status !== "ok") throw new Error("too few");
    expect(cardsYouLoseTo.cards.map((c) => c.card.id)).toEqual(eleven.slice(0, 10));
  });

  it("cover only the deck's battles in its own view (FR-003)", () => {
    const deck = "1-2-3-4-5-6-7-9";
    const counted = [...against(6, 6, HOG), ...someBattles(5, 5, { deck, opponentCards: [HOG] })];
    const one = deckView(doctorData(counted, { cards }), deck);
    expect(one?.cardsYouLoseTo).toEqual({ status: "too_few", battles: 5, needed: 6 });
    expect(one?.archetypes[0]).toMatchObject({ battles: 5, winPercent: 0 });
  });
});
