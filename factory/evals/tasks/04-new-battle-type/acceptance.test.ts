import { describe, expect, it } from "vitest";
import { normaliseBattle } from "../../src/battles/normalise";
import { isOneDeckBattle } from "../../src/deck-doctor/loss-rates";
import { parseBattles, type BattleRecord } from "../../src/deck-doctor/records";
import { BattleLogSchema } from "../../src/ingest/schemas";
import log from "../fixtures/battlelog-overlap-a.json";

const OWNER = "#PQL00000";
const DECK = [1, 2, 3, 4, 5, 6, 7, 8];

const modeOf = (type: string) => {
  const [first] = log;
  const [battle] = BattleLogSchema.parse([{ ...first, type }]);
  if (!battle) throw new Error("no fixture");
  const { battle: row } = normaliseBattle(battle, OWNER);
  expect(row.type).toBe(type);
  return row.modeClass;
};
const oneDeck = (type: string) =>
  isOneDeckBattle({ type, ownerDecks: [DECK], opponentDecks: [DECK] });
const record = (row: number, type: string): BattleRecord => [
  row,
  `2026-12-10T0${String(row)}:00:00.000Z`,
  "war",
  "loss",
  type,
  `${DECK.join(",")} --------`,
  8,
  0,
  DECK,
  8,
  0,
  0,
];

describe("warGauntlet battles", () => {
  it("are war battles", () => {
    expect(modeOf("warGauntlet")).toBe("war");
  });

  it("are never one-deck battles, even with 8 cards a side", () => {
    expect(oneDeck("warGauntlet")).toBe(false);
  });

  it("count as played but not towards the deck doctor's card and deck figures", () => {
    const chunk = JSON.stringify([record(2, "warGauntlet"), record(1, "riverRacePvP")]);
    const { played, counted } = parseBattles([chunk]);
    expect(played.map((b) => b.row)).toEqual([2, 1]);
    expect(counted.map((b) => b.row)).toEqual([1]);
  });
});

describe("other battle types", () => {
  it.each([
    ["riverRacePvP", "war", true],
    ["riverRaceDuel", "war", false],
    ["riverRaceDuelColosseum", "war", false],
    ["boatBattle", "war", false],
    ["pathOfLegend", "ladder_pol", true],
    ["challenge", "other", true],
  ])("%s is unchanged", (type, mode, one) => {
    expect(modeOf(type)).toBe(mode);
    expect(oneDeck(type)).toBe(one);
  });
});
