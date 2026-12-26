import { describe, expect, it } from "vitest";
import { listDecks } from "../../src/deck-doctor/decks";
import { averageElixir } from "../../src/deck-doctor/elixir";
import {
  deckCards,
  deckKey,
  parseBattles,
  type BattleRecord,
  type DeckCard,
} from "../../src/deck-doctor/records";
import { overview } from "../../src/deck-doctor/views";
import { counted } from "../support/doctor";

const plain = (...ids: number[]): DeckCard[] => ids.map((id) => ({ id, slot: null }));

describe("deckKey (playbook, Deck identity)", () => {
  it("US1 AS1: ignores the order of the cards", () => {
    expect(deckKey(plain(3, 1, 20, 2, 5, 4, 7, 6))).toBe("1-2-3-4-5-6-7-20");
  });

  it("US1 AS2: tells decks with another card in an Evolution or Hero slot apart", () => {
    const [a, b, ...rest] = plain(1, 2, 3, 4, 5, 6, 7, 8);
    if (!a || !b) throw new Error("no cards");
    const keys = [
      deckKey([a, b, ...rest]),
      deckKey([{ ...a, slot: "evolution" }, b, ...rest]),
      deckKey([a, { ...b, slot: "evolution" }, ...rest]),
      deckKey([a, { ...b, slot: "hero" }, ...rest]),
    ];
    expect(keys.slice(1)).toEqual(["1e-2-3-4-5-6-7-8", "1-2e-3-4-5-6-7-8", "1-2h-3-4-5-6-7-8"]);
    expect(new Set(keys).size).toBe(4);
  });

  it("can be read back", () => {
    expect(deckCards("1e-2-3h-4-5-6-7-26000000")).toEqual([
      { id: 1, slot: "evolution" },
      { id: 2, slot: null },
      { id: 3, slot: "hero" },
      ...plain(4, 5, 6, 7, 26000000),
    ]);
  });

  it.each([
    "",
    "1-2-3",
    "1-2-3-4-5-6-7-8-9",
    "1-2-3-4-5-6-7-x",
    "1-2-3-4-5-6-7-8 ",
    "a1-2-3-4-5-6-7-8",
    "1-2-3-4-5-6-7-1234567890",
  ])("refuses %j", (key) => {
    expect(deckCards(key)).toBeNull();
  });
});

const RECORD: BattleRecord = [
  1,
  "2026-01-05T12:00:00.000Z",
  "war",
  "loss",
  "PvP",
  "8,7,6,5,4,3,2,1 e-------",
  8,
  0,
  [11, 12, 13, 14, 15, 16, 17, 18],
  8,
  0,
  -3,
];
/** A record with fields changed by position. */
const record = (changes: Record<number, unknown> = {}) =>
  RECORD.map((field, i) => (i in changes ? changes[i] : field));
const parse = (...chunks: unknown[][]) => parseBattles(chunks.map((c) => JSON.stringify(c)));

describe("parseBattles (FR-004)", () => {
  it("reads a counted battle", () => {
    const { played, counted } = parse([record()]);
    const battle = { row: 1, time: "2026-01-05T12:00:00.000Z", result: "loss" };
    expect(played).toMatchObject([battle]);
    expect(counted).toEqual([
      {
        ...battle,
        mode: "war",
        deck: "1-2-3-4-5-6-7-8e",
        opponentCards: [11, 12, 13, 14, 15, 16, 17, 18],
        levelGap: -3,
      },
    ]);
  });

  it.each([
    ["a duel by type", { 4: "riverRaceDuel" }],
    ["a boat battle by type", { 4: "boatBattle" }],
    ["a duel by its 24 cards", { 6: 24 }],
    ["an opponent's odd deck size", { 9: 7, 11: null }],
    ["the owner's odd deck size", { 5: null, 6: 7, 11: null }],
    ["2v2 by the teammate", { 7: 1 }],
    ["2v2 by the second opponent", { 10: 1 }],
  ])("US2 AS6: counts %s in the time pattern only", (_name, changes) => {
    const { played, counted } = parse([record(changes)]);
    expect(played).toEqual([{ row: 1, time: "2026-01-05T12:00:00.000Z", result: "loss" }]);
    expect(counted).toEqual([]);
  });

  it("puts the newest first across chunks, then the last stored", () => {
    const at = (row: number, time: string) => record({ 0: row, 1: `2026-01-${time}:00.000Z` });
    const { played, counted } = parse(
      [at(9, "05T12:00"), at(10, "05T12:00")],
      [at(3, "07T12:00"), at(4, "06T12:00")],
    );
    expect(played.map((b) => b.row)).toEqual([3, 4, 10, 9]);
    expect(counted.map((b) => b.row)).toEqual([3, 4, 10, 9]);
  });

  it("tells decks apart that differ only by slot", () => {
    const own = (row: number, slots: string) => record({ 0: row, 5: `8,7,6,5,4,3,2,1 ${slots}` });
    const { counted } = parse([own(3, "--------"), own(2, "e-------"), own(1, "h-------")]);
    expect(counted.map((b) => b.deck.slice(-2))).toEqual(["-8", "8e", "8h"]);
  });

  it("reads nothing from no battles", () => {
    expect(parseBattles([])).toEqual({ played: [], counted: [] });
  });
});

describe("listDecks (FR-002)", () => {
  it("counts each deck's battles, the most recently played first", () => {
    const [a, b] = ["1-2-3-4-5-6-7-8", "1-2-3-4-5-6-7-9"];
    const at = (deck: string, day: string) =>
      counted({ deck, time: `2026-01-${day}T12:00:00.000Z` });
    expect(listDecks([at(b, "09"), at(a, "08"), at(b, "07"), at(b, "06")])).toEqual([
      { deck: b, battles: 3, lastPlayed: "2026-01-09T12:00:00.000Z" },
      { deck: a, battles: 1, lastPlayed: "2026-01-08T12:00:00.000Z" },
    ]);
  });
});

describe("averageElixir", () => {
  it("leaves out cards with no cost, but not a cost of 0", () => {
    expect(averageElixir([4, 3, null])).toBe(3.5);
    expect(averageElixir([4, 0])).toBe(2);
    expect(averageElixir([null])).toBeNull();
    expect(averageElixir([])).toBeNull();
  });
});

describe("overview (FR-002, FR-005)", () => {
  const cards = new Map([
    [1, { name: "Knight", elixirCost: 3 }],
    [2, { name: "Mirror", elixirCost: null }],
  ]);

  it("names each deck's cards and says which its average leaves out", () => {
    const battles = [counted({ deck: "1e-2-3-4-5-6-7-8" })];
    const { decks } = overview({ played: battles, counted: battles }, cards);
    expect(decks[0]?.cards.slice(0, 3)).toEqual([
      { id: 1, name: "Knight", slot: "evolution" },
      { id: 2, name: "Mirror", slot: null },
      { id: 3, name: null, slot: null },
    ]);
    expect(decks[0]?.elixir.average).toBe(3);
    expect(decks[0]?.elixir.leftOut.slice(0, 2)).toEqual([
      { id: 2, name: "Mirror" },
      { id: 3, name: null },
    ]);
  });

  it("gives the dates of the first and last battle", () => {
    const battles = ["09", "08", "07"].map((d) => counted({ time: `2026-01-${d}T12:00:00.000Z` }));
    expect(overview({ played: battles, counted: battles }, cards).range).toEqual({
      battles: 3,
      from: "2026-01-07T12:00:00.000Z",
      to: "2026-01-09T12:00:00.000Z",
    });
    expect(overview({ played: battles, counted: [] }, cards)).toMatchObject({
      range: null,
      decks: [],
    });
  });
});
