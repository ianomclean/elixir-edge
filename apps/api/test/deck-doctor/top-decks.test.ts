import { describe, expect, it } from "vitest";
import {
  addCounts,
  battlesFromLog,
  countWinConditions,
  isCompleteSample,
} from "../../src/deck-doctor/top-decks";
import { BattleLogSchema, type BattleLog } from "../../src/ingest/schemas";
import topPlayerLog from "../fixtures/battlelog-top-player.json";

const [HOG, BALLOON, LAVA] = [26000021, 26000006, 26000029];
const PLAYER = "#PQL0008Q";
const log = BattleLogSchema.parse(topPlayerLog);
type Battle = BattleLog[number];

/** The fixture's newest battle, changed. */
function battle(changes: Partial<Battle>): Battle {
  const [first] = log;
  if (!first) throw new Error("empty fixture");
  return { ...first, type: "pathOfLegend", ...changes };
}
const side = (first: number, size = 8, tag = PLAYER): Battle["team"] => {
  const [player] = battle({}).team;
  const card = player?.cards[0];
  if (!player || !card) throw new Error("no player");
  const cards = Array.from({ length: size }, (_, i) => ({ ...card, id: first + i }));
  return [{ ...player, tag, cards }];
};
const firstCard = (battles: BattleLog, tag = PLAYER) =>
  battlesFromLog(battles, tag)[0]?.deck[0]?.id;

describe("battlesFromLog: the latest deck (FR-018)", () => {
  it("takes the deck of the latest Path of Legends battle, not of a later battle of another type", () => {
    expect(firstCard(log)).toBe(HOG);
  });

  it("goes by battle time, whatever the order of the log", () => {
    const older = battle({ battleTime: "20261209T100000.000Z", team: side(100) });
    const newer = battle({ battleTime: "20261209T110000.000Z", team: side(200) });
    expect(firstCard([older, newer])).toBe(200);
    expect(firstCard([newer, older])).toBe(200);
  });

  it("takes the player's own deck, whichever side they are on", () => {
    const swapped = battle({ team: side(100, 8, "#PQL0008U"), opponent: side(200) });
    expect(firstCard([swapped])).toBe(200);
  });

  it("skips a battle without one 8-card deck a side for the next latest", () => {
    const good = battle({ battleTime: "20261201T100000.000Z", team: side(300) });
    const odd = (changes: Partial<Battle>) =>
      battle({ battleTime: "20261209T100000.000Z", ...changes });
    expect(firstCard([odd({ team: side(100, 7) }), good])).toBe(300);
    expect(firstCard([odd({ team: [...side(100), ...side(1, 8, "#PQL0008J")] }), good])).toBe(300);
    expect(firstCard([odd({ team: side(1, 8, "#PQL0008J") }), good])).toBe(300);
  });

  it("finds none in a log without one", () => {
    expect(battlesFromLog([], PLAYER)).toEqual([]);
    expect(battlesFromLog([battle({ type: "PvP" })], PLAYER)).toEqual([]);
  });
});

const cards = (elixirCost: number | undefined, ...ids: number[]) =>
  ids.map((id) => ({ id, elixirCost }));

describe("countWinConditions (FR-019)", () => {
  it("counts decks and averages their averages", () => {
    expect(countWinConditions([cards(3, HOG, 1), cards(4, HOG, 2)])).toEqual([
      { cardId: HOG, decks: 2, averageElixir: 3.5 },
    ]);
  });

  it("counts a deck with two win conditions under each", () => {
    expect(countWinConditions([cards(4, LAVA, BALLOON)])).toEqual([
      { cardId: BALLOON, decks: 1, averageElixir: 4 },
      { cardId: LAVA, decks: 1, averageElixir: 4 },
    ]);
  });

  it("leaves a card with no cost out of the average", () => {
    expect(countWinConditions([[...cards(4, HOG), ...cards(undefined, 28000006)]])).toEqual([
      { cardId: HOG, decks: 1, averageElixir: 4 },
    ]);
  });

  it("counts nothing for a deck with no win condition or no cost at all", () => {
    expect(countWinConditions([cards(3, 1, 2), cards(undefined, HOG)])).toEqual([]);
  });
});

describe("addCounts", () => {
  it("weights each batch by its decks", () => {
    expect(
      addCounts([
        { cardId: HOG, decks: 1, averageElixir: 2 },
        { cardId: LAVA, decks: 2, averageElixir: 4 },
        { cardId: HOG, decks: 3, averageElixir: 4 },
      ]),
    ).toEqual([
      { cardId: HOG, decks: 4, averageElixir: 3.5 },
      { cardId: LAVA, decks: 2, averageElixir: 4 },
    ]);
  });
});

describe("isCompleteSample (FR-021)", () => {
  it.each([
    [9, 10, true],
    [8, 10, false],
    [135, 150, true],
    [134, 150, false],
    [148, 148, true],
    [0, 0, false],
  ])("%i of %i players read: %s", (read, players, complete) => {
    expect(isCompleteSample(read, players)).toBe(complete);
  });
});
