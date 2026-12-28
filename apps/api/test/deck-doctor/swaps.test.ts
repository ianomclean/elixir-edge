import { describe, expect, it } from "vitest";
import type { CoverageItem } from "../../src/deck-doctor/coverage";
import { answerTo, rankSwaps, type SwapData, type TopRate } from "../../src/deck-doctor/swaps";
import {
  ARCHERS,
  ARROWS,
  BABY_DRAGON,
  BALLOON,
  BARREL,
  CANNON,
  FIREBALL,
  GOBLINS,
  GOLEM,
  HOG,
  KNIGHT,
  LOG,
  MINI_PEKKA,
  MINIONS,
  MUSKETEER,
  ONE_AIR,
  owned,
  PRINCE,
  STORED,
  swapped,
} from "../support/doctor-deck";

const [HORDE, GANG, BARBARIANS, SKARMY, BOMBER, SKELETONS] = [
  26000022, 26000041, 26000008, 26000012, 26000013, 26000010,
];
const [TESLA, X_BOW, GRAVEYARD, UNKNOWN] = [27000006, 27000008, 28000010, 26999999];
const COSTS = new Map([
  ...[...STORED].map(([id, c]): [number, number | null] => [id, c.elixirCost]),
  [HORDE, 5],
  [GANG, 3],
  [BARBARIANS, 5],
  [SKARMY, 3],
  [BOMBER, 2],
  [SKELETONS, 1],
  [TESLA, 4],
  [X_BOW, 6],
  [GRAVEYARD, 5],
  [UNKNOWN, 6],
]);
const costOf = (id: number) => COSTS.get(id) ?? null;
const data = (changes: Partial<SwapData> = {}): SwapData => ({
  deck: ONE_AIR,
  owned: [],
  costOf,
  topRates: new Map(),
  ...changes,
});
const rates = (...of: [id: number, wins: number, battles: number][]) =>
  new Map(of.map(([id, wins, battles]): [number, TopRate] => [id, { wins, battles }]));
const swaps = (item: CoverageItem, changes: Partial<SwapData>) => rankSwaps(item, data(changes));
const cardsIn = (item: CoverageItem, changes: Partial<SwapData>) =>
  swaps(item, changes).map((s) => s.in);

describe("what answers a card lost to (FR-015)", () => {
  const NO_BUILDING = swapped([CANNON, BOMBER]);
  const answer = (card: number, deck = ONE_AIR, cost = costOf) =>
    answerTo(card, { deck, costOf: cost });

  it("US2 AS10: a small spell for a swarm", () => {
    expect(answer(GANG)).toBe("smallSpell");
  });
  it("US2 AS11: a small spell for Minion Horde, a swarm that also flies", () => {
    expect(answer(HORDE)).toBe("smallSpell");
  });
  it("a card that hits air for one that flies, even a win condition", () => {
    expect(answer(BALLOON)).toBe("hitsAir");
    expect(answer(BABY_DRAGON)).toBe("hitsAir");
  });
  it("US2 AS14: a tank killer for Barbarians, and any ground troop from 5 elixir", () => {
    expect(answer(BARBARIANS)).toBe("tankKiller");
    expect(answer(GOLEM, NO_BUILDING)).toBe("tankKiller");
    expect(answer(MINI_PEKKA)).toBeNull();
  });
  it("a building for any other ground win condition, if the deck has none", () => {
    expect(answer(HOG, NO_BUILDING)).toBe("building");
    expect(answer(HOG)).toBeNull();
    // It may be one, so it can't be said that the deck has none.
    expect(answer(HOG, swapped([CANNON, UNKNOWN]))).toBeNull();
  });
  it("US2 AS7: nothing for any other card", () => {
    expect(answer(KNIGHT, NO_BUILDING)).toBeNull();
    expect(answer(X_BOW, NO_BUILDING)).toBeNull();
    expect(answer(FIREBALL, NO_BUILDING)).toBeNull();
  });
  it("US2 AS15: nothing for Graveyard, which is no swarm", () => {
    expect(answer(GRAVEYARD, NO_BUILDING)).toBeNull();
  });
  it("nothing for a card that isn't on the role list or has no cost", () => {
    expect(answer(UNKNOWN)).toBeNull();
    expect(answer(GOLEM, ONE_AIR, () => null)).toBeNull();
  });
});

describe("the card in (FR-016)", () => {
  it("US2 AS2: is the highest level first, on one scale for every rarity", () => {
    const cards = [owned(ARCHERS, 2, 16), owned(MINIONS, 1, 8), owned(BABY_DRAGON, 3, 11)];
    expect(cardsIn("hitsAir", { owned: cards })).toEqual([MINIONS, ARCHERS, BABY_DRAGON]);
  });

  it("US2 AS3: at the same level, is the one closer in elixir to the card it replaces", () => {
    // Baby Dragon (4) would replace Knight (3): Minions replace it for the same elixir.
    const cards = [owned(BABY_DRAGON), owned(MINIONS)];
    expect(cardsIn("hitsAir", { owned: cards })).toEqual([MINIONS, BABY_DRAGON]);
  });

  it("goes to the lower card ID in a tie", () => {
    const cards = [owned(MINIONS), owned(ARCHERS)];
    expect(cardsIn("hitsAir", { owned: cards })).toEqual([ARCHERS, MINIONS]);
  });

  it("fills the role, is not in the deck, isn't taken by another, and has its cost stored", () => {
    expect(cardsIn("hitsAir", { owned: [owned(MUSKETEER), owned(PRINCE)] })).toEqual([]);
    const cards = [owned(ARCHERS), owned(MINIONS)];
    expect(cardsIn("hitsAir", { owned: cards, taken: new Set([ARCHERS]) })).toEqual([MINIONS]);
    const cost = (id: number) => (id === ARCHERS ? null : costOf(id));
    expect(cardsIn("hitsAir", { owned: cards, costOf: cost })).toEqual([MINIONS]);
  });

  it("is a big spell or, beside a small one, a second small one", () => {
    const cards = [owned(BARREL), owned(FIREBALL, 1)];
    const small = swapped([FIREBALL, SKELETONS]);
    expect(cardsIn("secondSpell", { deck: small, owned: cards })).toEqual([BARREL, FIREBALL]);
    const none = swapped([FIREBALL, SKELETONS], [LOG, BOMBER]);
    expect(cardsIn("secondSpell", { deck: none, owned: cards })).toEqual([FIREBALL]);
  });

  it("US2 AS12: is another small spell when the deck has one, which stays", () => {
    expect(swaps("smallSpell", { owned: [owned(LOG), owned(ARROWS)] })).toEqual([
      { in: ARROWS, out: KNIGHT },
    ]);
    expect(swaps("smallSpell", { owned: [owned(LOG)] })).toEqual([]);
  });
});

describe("top players' win rates (FR-016)", () => {
  // Tesla is one level below Musketeer, and both fill the gap.
  const deck = swapped([MUSKETEER, BOMBER]);
  const cards = [owned(MUSKETEER), owned(TESLA, 1)];
  const order = (topRates: SwapData["topRates"]) =>
    cardsIn("hitsAir", { deck, owned: cards, topRates });

  it("US2 AS16: put the higher rate first, whatever the levels", () => {
    // 58% of 60 and 51% of 80.
    expect(order(rates([TESLA, 35, 60], [MUSKETEER, 41, 80]))).toEqual([TESLA, MUSKETEER]);
  });
  it("US2 AS17: don't count below 20 battles, and do at 20", () => {
    expect(order(rates([TESLA, 19, 19], [MUSKETEER, 41, 80]))).toEqual([MUSKETEER, TESLA]);
    expect(order(rates([TESLA, 20, 20], [MUSKETEER, 41, 80]))).toEqual([TESLA, MUSKETEER]);
    expect(order(rates([TESLA, 1, 20], [MUSKETEER, 19, 19]))).toEqual([TESLA, MUSKETEER]);
  });
  it("US2 AS18, US2 AS19: put a card without one after, and rank by level with none", () => {
    expect(order(rates([TESLA, 1, 20]))).toEqual([TESLA, MUSKETEER]);
    expect(order(rates([MUSKETEER, 1, 20]))).toEqual([MUSKETEER, TESLA]);
    expect(order(new Map())).toEqual([MUSKETEER, TESLA]);
  });
  it("US2 AS20: put the higher level first at equal rates, compared before rounding", () => {
    expect(order(rates([TESLA, 40, 80], [MUSKETEER, 20, 40]))).toEqual([MUSKETEER, TESLA]);
    expect(order(rates([TESLA, 501, 1000], [MUSKETEER, 500, 1000]))).toEqual([TESLA, MUSKETEER]);
  });
});

describe("the card out (FR-016)", () => {
  const out = (cost = costOf, deck = ONE_AIR, into = ARCHERS, item: CoverageItem = "hitsAir") =>
    swaps(item, { deck, owned: [owned(into)], costOf: cost })[0]?.out;
  const costing = (changes: Record<number, number | null>) => (id: number) =>
    id in changes ? (changes[id] ?? null) : costOf(id);

  it("is the closest in elixir, then the lower card ID", () => {
    expect(out()).toBe(KNIGHT);
    expect(out(costing({ [KNIGHT]: 5 }))).toBe(GOBLINS);
    expect(out(costing({ [KNIGHT]: 2 }))).toBe(KNIGHT);
  });

  it("is worked out for each card in", () => {
    // With two tank killers, one can go: Mini P.E.K.K.A costs 4, as Baby Dragon does.
    const deck = swapped([MUSKETEER, PRINCE]);
    const both = swaps("hitsAir", { deck, owned: [owned(ARCHERS), owned(BABY_DRAGON, 1)] });
    expect(both.map((s) => s.out)).toEqual([KNIGHT, MINI_PEKKA]);
  });

  it("is never a win condition, one that fills the role, or one whose loss opens a gap", () => {
    // Knight and Goblins cost far more than the rest, yet only they may go.
    expect(out(costing({ [KNIGHT]: 9, [GOBLINS]: 8 }))).toBe(GOBLINS);
  });

  it("is the only building just for another building", () => {
    const deck = [CANNON, MUSKETEER, MINI_PEKKA, HOG, FIREBALL, LOG];
    expect(out(costOf, deck)).toBeUndefined();
    expect(out(costOf, deck, TESLA)).toBe(CANNON);
    expect(out(costOf, [...deck, 27000009])).toBe(CANNON);
  });

  it("may have a role another card also has", () => {
    const deck = [MUSKETEER, MINI_PEKKA, PRINCE, HOG, FIREBALL, LOG, ARROWS];
    expect(out(costOf, deck)).toBe(ARROWS);
  });

  it("has its cost stored", () => {
    expect(out(costing({ [KNIGHT]: null }))).toBe(GOBLINS);
  });
});
