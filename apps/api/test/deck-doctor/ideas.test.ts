import { describe, expect, it } from "vitest";
import type { LevelledCard } from "../../src/deck-doctor/contract";
import { findIdeas, type IdeaData } from "../../src/deck-doctor/ideas";
import { winConditionOf } from "../../src/deck-doctor/ladder";
import { shownCard, type StoredCards } from "../../src/deck-doctor/views";
import { someBattles, storedCard } from "../support/doctor";
import {
  ARCHERS,
  ARROWS,
  BABY_DRAGON,
  BALLOON,
  BARREL,
  CANNON,
  FIREBALL,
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

const [GANG, TESLA, SKELETONS] = [26000041, 27000006, 26000010];
const CARDS: StoredCards = new Map([
  ...STORED,
  [GANG, storedCard("Goblin Gang", 3)],
  [TESLA, storedCard("Tesla", 4)],
  [SKELETONS, storedCard("Skeletons", 1)],
]);
/** The deck with no gap at all. */
const FULL = swapped([KNIGHT, ARCHERS]);
const lost = (card: number, losses: number, of: number) =>
  someBattles(of, losses, { opponentCards: [card] });

function find(deck: number[], changes: Partial<IdeaData> = {}) {
  const named = winConditionOf(deck, (id) => CARDS.get(id)?.elixirCost ?? null);
  return findIdeas({
    deck: deck.map((id): LevelledCard => ({ ...shownCard(CARDS, id), slot: null, level: 14 })),
    winCondition: named === null ? null : shownCard(CARDS, named),
    battles: someBattles(20, 10),
    cards: CARDS,
    owned: [],
    topLevel: 16,
    sample: null,
    topRates: new Map(),
    ...changes,
  });
}
const pairs = ({ items }: ReturnType<typeof find>) => items.map((i) => [i.out.id, i.in.id]);
const texts = ({ items }: ReturnType<typeof find>, idea = 0) =>
  items[idea]?.reasons.map((r) => r.text);

describe("the reasons (FR-017)", () => {
  it("US2 AS1: joins one card that hits air and the losses to Balloon, each with its battles", () => {
    const battles = [...lost(BALLOON, 7, 10), ...someBattles(24, 10)];
    const ideas = find(ONE_AIR, { battles, owned: [owned(ARCHERS, 3)] });
    const [idea] = ideas.items;
    expect(ideas).toMatchObject({ battles: 34, claim: "battles" });
    expect(idea?.in).toMatchObject({ name: "Archers", level: 13, elixirCost: 3 });
    expect(idea?.out).toMatchObject({ name: "Knight", level: 14 });
    expect(idea?.answers).toEqual([BALLOON]);
    expect(idea?.reasons).toEqual([
      {
        kind: "gap",
        text: "Only 1 of your cards hits air",
        evidence: [{ label: "34 battles", claim: "battles", battles: 34 }],
        sample: null,
      },
      {
        kind: "loss",
        text: "You lost 70% of 10 battles against Balloon, against 50% overall",
        evidence: [
          { label: "10 battles", claim: "card:26000006", battles: 10 },
          { label: "34 battles overall", claim: "battles", battles: 34 },
        ],
        sample: null,
      },
      {
        kind: "levels",
        text: "Your Archers is level 13, and Knight is 14. Deck stays at 3.25 elixir",
        evidence: [],
        sample: null,
      },
    ]);
  });

  it("US2 AS10: answers a swarm with a small spell", () => {
    const battles = [...lost(GANG, 7, 10), ...someBattles(24, 10)];
    const ideas = find(FULL, { battles, owned: [owned(ARROWS, 2)] });
    expect(texts(ideas)).toEqual([
      "You lost 70% of 10 battles against Goblin Gang, against 50% overall",
      "Your Arrows is level 14, the same as Goblins. Deck goes from 3.25 to 3.38 elixir",
      "Arrows is a small spell",
    ]);
  });

  it("US2 AS16: gives the top players' rate straight after the check, with its sample", () => {
    const ideas = find(ONE_AIR, {
      owned: [owned(MUSKETEER), owned(TESLA, 3)],
      sample: { sampledAt: "2026-12-10T07:15:00.000Z", outOfDate: false },
      topRates: new Map([[TESLA, { battles: 60, wins: 35 }]]),
    });
    expect(texts(ideas)).toEqual([
      "Only 1 of your cards hits air",
      "Top players: 58% win, n=60",
      "Your Tesla is level 13, and Knight is 14. Deck goes from 3.25 to 3.38 elixir",
    ]);
    expect(ideas.items[0]?.reasons[1]).toMatchObject({
      evidence: [],
      sample: { outOfDate: false, winCondition: { name: "Hog Rider" } },
    });
  });

  it("US2 AS17, US2 AS19, US2 AS21: gives no rate below 20, with no sample or win condition, and marks an old one", () => {
    const topRates = new Map([[ARCHERS, { battles: 19, wins: 19 }]]);
    const sample = { sampledAt: "2026-12-01T07:15:00.000Z", outOfDate: true };
    const kinds = (deck: number[], changes: Partial<IdeaData>) =>
      find(deck, { owned: [owned(ARCHERS)], ...changes }).items[0]?.reasons.map((r) => r.kind);
    const without = ["gap", "levels", "role"];
    expect(kinds(ONE_AIR, { sample, topRates })).toEqual(without);
    const enough = new Map([[ARCHERS, { battles: 20, wins: 12 }]]);
    expect(kinds(ONE_AIR, { sample: null, topRates: enough })).toEqual(without);
    const noWin = swapped([HOG, SKELETONS]);
    expect(
      find(noWin, { owned: [owned(ARCHERS)], sample, topRates: enough }).items[0]?.reasons.map(
        (r) => r.kind,
      ),
    ).toEqual(without);
    const [idea] = find(ONE_AIR, { owned: [owned(ARCHERS)], sample, topRates: enough }).items;
    expect(idea?.reasons[1]).toMatchObject({
      text: "Top players: 60% win, n=20",
      sample: { outOfDate: true },
    });
  });

  it("says what the card in does, and when both are buildings", () => {
    const deck = [CANNON, MUSKETEER, MINI_PEKKA, HOG, FIREBALL, LOG];
    expect(texts(find(deck, { owned: [owned(TESLA)] }))?.[2]).toBe(
      "Tesla hits air, and is a building like Cannon",
    );
    expect(texts(find(ONE_AIR, { owned: [owned(ARCHERS)] }))?.[2]).toBe("Archers hits air");
    const role = (deck: number[], into: number) => texts(find(deck, { owned: [owned(into)] }))?.[2];
    const spells = swapped([FIREBALL, ARCHERS]);
    expect(role(spells, FIREBALL)).toBe("Fireball is a big spell");
    expect(role(spells, BARREL)).toBe("Barbarian Barrel is a second small spell");
    expect(role(swapped([LOG, ARCHERS]), LOG)).toBe("The Log is a small spell");
    expect(role(swapped([HOG, ARCHERS]), HOG)).toBe("Hog Rider is a win condition");
    expect(role(swapped([MINI_PEKKA, ARCHERS]), PRINCE)).toBe("Prince is a tank killer");
  });

  it("names each gap", () => {
    const gap = (deck: number[], into: number) => texts(find(deck, { owned: [owned(into)] }))?.[0];
    expect(gap(swapped([MUSKETEER, SKELETONS]), ARCHERS)).toBe("None of your cards hits air");
    expect(gap(swapped([FIREBALL, ARCHERS]), FIREBALL)).toBe(
      "Your deck has no big spell or second small spell",
    );
    expect(gap(swapped([LOG, ARCHERS]), LOG)).toBe("Your deck has no small spell");
    expect(gap(swapped([HOG, ARCHERS]), HOG)).toBe("Your deck has no win condition");
    expect(gap(swapped([MINI_PEKKA, ARCHERS]), PRINCE)).toBe("Your deck has no tank killer");
  });

  it("keeps each to 80 characters, not counting names (SC-003)", () => {
    const battles = [...lost(BALLOON, 700, 1000), ...someBattles(1000, 100)];
    const { items } = find(swapped([LOG, SKELETONS]), {
      battles,
      owned: [owned(ARCHERS, 15), owned(ARROWS, 15), owned(FIREBALL), owned(TESLA)],
      sample: { sampledAt: "2026-12-10T07:15:00.000Z", outOfDate: false },
      topRates: new Map([[ARCHERS, { battles: 1000, wins: 1000 }]]),
    });
    expect(items).toHaveLength(3);
    const names = [...CARDS.values()].map((c) => c.name).sort((a, b) => b.length - a.length);
    for (const { text } of items.flatMap((i) => i.reasons)) {
      const bare = names.reduce((left, name) => left.replaceAll(name, ""), text);
      expect(bare.length, text).toBeLessThanOrEqual(80);
    }
  });
});

describe("which ideas (FR-014)", () => {
  const AIR = [owned(ARCHERS), owned(MINIONS, 1), owned(BABY_DRAGON, 2), owned(TESLA, 3)];

  it("gives a check's next best swaps when there are fewer than 3 checks, and at most 3", () => {
    expect(pairs(find(ONE_AIR, { owned: AIR })).map(([, into]) => into)).toEqual([
      ARCHERS,
      MINIONS,
      BABY_DRAGON,
    ]);
    expect(find(ONE_AIR, { owned: AIR.slice(0, 1) }).items).toHaveLength(1);
  });

  it("puts gaps first, then cards lost to by how far above, each one's best before any next best", () => {
    const battles = [...lost(GOLEM, 8, 10), ...lost(GANG, 9, 10), ...someBattles(20, 0)];
    const ideas = find(ONE_AIR, {
      battles,
      owned: [...AIR, owned(ARROWS), owned(PRINCE)],
    });
    expect(ideas.items.map((i) => i.reasons[0]?.kind)).toEqual(["gap", "loss", "loss"]);
    expect(pairs(ideas).map(([, into]) => into)).toEqual([ARCHERS, ARROWS, PRINCE]);
    expect(ideas.items.map((i) => i.answers)).toEqual([[], [GANG], [GOLEM]]);
  });

  it("never gives the same pair twice, though two cards lost to have the same answer", () => {
    const battles = [...lost(BALLOON, 9, 10), ...lost(MINIONS + 10, 0, 1), ...someBattles(20, 0)];
    const both = [...battles, ...lost(BABY_DRAGON, 8, 10)];
    const ideas = find(FULL, { battles: both, owned: [owned(MINIONS), owned(BABY_DRAGON, 1)] });
    expect(new Set(pairs(ideas).map(String)).size).toBe(ideas.items.length);
    expect(ideas.items).toHaveLength(2);
    expect(ideas.items.map((i) => i.reasons[0]?.text)).toEqual([
      expect.stringContaining("Balloon"),
      expect.stringContaining("Baby Dragon"),
    ]);
    // Either answers both, so "See the fix" finds one for each.
    expect(ideas.items.map((i) => i.answers)).toEqual([
      [BALLOON, BABY_DRAGON],
      [BALLOON, BABY_DRAGON],
    ]);
  });

  it("needs 10 points above overall, decided before rounding", () => {
    const battles = (losses: number) => [...lost(GANG, losses, 10), ...someBattles(10, 4)];
    // 60% against 50% is 10 points; 50% against 45% isn't.
    expect(find(FULL, { battles: battles(6), owned: [owned(ARROWS)] }).items).toHaveLength(1);
    expect(find(FULL, { battles: battles(5), owned: [owned(ARROWS)] }).items).toEqual([]);
  });

  it("US2 AS13: ignores a swarm met in 5 battles, all lost", () => {
    const battles = [...lost(GANG, 5, 5), ...someBattles(20, 5)];
    expect(find(FULL, { battles, owned: [owned(ARROWS)] }).items).toEqual([]);
  });

  it("US2 AS7: gives none for a card with no answer, and none for a missing building alone", () => {
    const battles = [...lost(KNIGHT, 9, 10), ...someBattles(20, 0)];
    expect(find(FULL, { battles, owned: [owned(ARROWS), owned(TESLA)] }).items).toEqual([]);
    const bare = FULL.map((id) => (id === CANNON ? SKELETONS : id));
    expect(find(bare, { owned: [owned(TESLA), owned(CANNON)] }).items).toEqual([]);
  });

  it("US2 AS8: says how many battles it checked when it finds none", () => {
    expect(find(ONE_AIR)).toEqual({ battles: 20, claim: "battles", items: [] });
  });

  it("leaves out cards that are in another war deck (FR-024)", () => {
    const taken = new Set([ARCHERS]);
    expect(pairs(find(ONE_AIR, { owned: AIR, taken }))[0]?.[1]).toBe(MINIONS);
  });

  it("US2 AS9: gives the same ideas for the same data", () => {
    const battles = [...lost(BALLOON, 7, 10), ...someBattles(24, 10)];
    expect(find(ONE_AIR, { battles, owned: AIR })).toEqual(find(ONE_AIR, { battles, owned: AIR }));
  });
});
