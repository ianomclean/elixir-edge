import { describe, expect, it } from "vitest";
import { checkCoverage, type CoverageItem } from "../../src/deck-doctor/coverage";
import { deckView } from "../../src/deck-doctor/views";
import { doctorData, someBattles } from "../support/doctor";

// Listed cards with one role each, or none (KNIGHT, GOBLINS…).
const [ARCHERS, MUSKETEER, HOG, PEKKA, CANNON] = [26000001, 26000014, 26000021, 26000004, 27000000];
const [LOG, BARREL, FIREBALL, FREEZE, RAGE] = [28000011, 28000015, 28000000, 28000005, 28000002];
const NONE = [26000000, 26000002, 26000010, 26000011, 26000013, 26000020, 26000025, 26000027];
const [BALLOON, LAVA, UNLISTED] = [26000006, 26000029, 26999999];

const deck = (...cards: number[]) => [...cards, ...NONE].slice(0, 8);
const item = (name: CoverageItem, cards: number[]) =>
  checkCoverage(cards).find((c) => c.item === name);

describe("checkCoverage (FR-010)", () => {
  it("US4 AS1: 1 card that hits air is a gap, 1 of 2; 2 pass", () => {
    expect(item("hitsAir", deck(ARCHERS))).toEqual({
      item: "hitsAir",
      status: "gap",
      have: 1,
      need: 2,
      cards: [ARCHERS],
    });
    expect(item("hitsAir", deck(ARCHERS, MUSKETEER))).toMatchObject({ status: "met", have: 2 });
  });

  it("US4 AS2: 1 small spell passes, but not as a big or second spell", () => {
    expect(item("smallSpell", deck(LOG))).toMatchObject({ status: "met", cards: [LOG] });
    expect(item("secondSpell", deck(LOG))).toMatchObject({ status: "gap", have: 0, cards: [] });
  });

  it("US4 AS3: 2 small spells pass both", () => {
    expect(item("smallSpell", deck(LOG, BARREL))).toMatchObject({ status: "met" });
    expect(item("secondSpell", deck(LOG, BARREL))).toMatchObject({
      status: "met",
      cards: [LOG, BARREL],
    });
  });

  it("passes the second spell with a big one alone, but not the small spell", () => {
    expect(item("secondSpell", deck(FIREBALL))).toMatchObject({ status: "met", cards: [FIREBALL] });
    expect(item("secondSpell", deck(LOG, FIREBALL))).toMatchObject({ cards: [FIREBALL] });
    expect(item("smallSpell", deck(FIREBALL))).toMatchObject({ status: "gap" });
  });

  it("counts no spell that is neither small nor big, such as Freeze and Rage", () => {
    for (const spell of [FREEZE, RAGE]) {
      expect(item("smallSpell", deck(spell))).toMatchObject({ status: "gap", have: 0 });
      expect(item("secondSpell", deck(spell))).toMatchObject({ status: "gap", have: 0 });
      expect(item("secondSpell", deck(LOG, spell))).toMatchObject({ status: "gap" });
    }
  });

  it("US4 AS4: a missing building is optional, not a gap", () => {
    expect(item("building", deck())).toMatchObject({ status: "optional", have: 0, need: 1 });
    expect(item("building", deck(CANNON))).toMatchObject({ status: "met", cards: [CANNON] });
  });

  it("checks the win condition and the tank killer", () => {
    expect(item("winCondition", deck(HOG))).toMatchObject({ status: "met", cards: [HOG] });
    expect(item("winCondition", deck())).toMatchObject({ status: "gap" });
    expect(item("tankKiller", deck(PEKKA))).toMatchObject({ status: "met", cards: [PEKKA] });
    expect(item("tankKiller", deck())).toMatchObject({ status: "gap" });
  });

  it("can't tell what is missing with an unclassified card, but still sees what is met (FR-015)", () => {
    const statuses = checkCoverage(deck(HOG, LOG, UNLISTED)).map((c) => [c.item, c.status]);
    expect(statuses).toEqual([
      ["hitsAir", "unknown"],
      ["smallSpell", "met"],
      ["secondSpell", "unknown"],
      ["winCondition", "met"],
      ["tankKiller", "unknown"],
      ["building", "unknown"],
    ]);
  });
});

describe("the deck view's coverage and elixir", () => {
  const names = new Map([
    [HOG, { name: "Hog Rider", elixirCost: 4 }],
    [BALLOON, { name: "Balloon", elixirCost: 5 }],
    [LAVA, { name: "Lava Hound", elixirCost: 7 }],
    [ARCHERS, { name: "Archers", elixirCost: null }],
  ]);
  const view = (cards: number[], overrides: Parameters<typeof doctorData>[1] = {}) => {
    const key = cards.toSorted((a, b) => a - b).join("-");
    return deckView(
      doctorData(someBattles(3, 1, { deck: key }), { cards: names, ...overrides }),
      key,
    );
  };
  const sample = {
    sampledAt: "2026-12-10T07:15:00.000Z",
    counts: [
      { cardId: HOG, decks: 12, averageElixir: 3.1 },
      { cardId: LAVA, decks: 4, averageElixir: 4.2 },
    ],
  };

  it("gives n, the claim and each unclassified card (FR-006, FR-015)", () => {
    const coverage = view(deck(HOG, UNLISTED))?.coverage;
    expect(coverage).toMatchObject({
      battles: 3,
      claim: "battles",
      unclassified: [{ id: UNLISTED, name: null }],
    });
    expect(coverage?.items[3]).toEqual({
      item: "winCondition",
      status: "met",
      have: 1,
      need: 1,
      cards: [{ id: HOG, name: "Hog Rider" }],
    });
  });

  it("US4 AS5: compares with the sampled decks of its win condition", () => {
    expect(view(deck(HOG, ARCHERS), { sample })?.elixir).toMatchObject({
      average: 4,
      battles: 3,
      claim: "battles",
      sample: { sampledAt: sample.sampledAt, outOfDate: false },
      topPlayers: [{ card: { name: "Hog Rider" }, decks: 12, average: 3.1 }],
    });
  });

  it("US4 AS6: says no sampled deck uses it, with or without a sample", () => {
    const none = [{ card: { id: BALLOON, name: "Balloon" }, decks: 0 }];
    expect(view(deck(BALLOON), { sample })?.elixir).toMatchObject({ average: 5, topPlayers: none });
    expect(view(deck(BALLOON))?.elixir).toMatchObject({ sample: null, topPlayers: none });
  });

  it("compares each of two win conditions, and none without one", () => {
    expect(view(deck(BALLOON, LAVA), { sample })?.elixir.topPlayers).toEqual([
      { card: { id: BALLOON, name: "Balloon" }, decks: 0 },
      { card: { id: LAVA, name: "Lava Hound" }, decks: 4, average: 4.2 },
    ]);
    expect(view(deck(), { sample })?.elixir.topPlayers).toEqual([]);
  });

  it("marks a sample more than 48 hours old, not one exactly 48 (FR-021)", () => {
    const outOfDate = (now: string) =>
      view(deck(HOG), { sample, now: new Date(now) })?.elixir.sample?.outOfDate;
    expect(outOfDate("2026-12-12T07:15:00.000Z")).toBe(false);
    expect(outOfDate("2026-12-12T07:15:00.001Z")).toBe(true);
  });
});
