import { describe, expect, it } from "vitest";
import { addPairs, battlesFromLog, countPairs } from "../../src/deck-doctor/top-decks";
import { BattleLogSchema, type BattleLog } from "../../src/ingest/schemas";
import topPlayerLog from "../fixtures/battlelog-top-player.json";

const [HOG, BALLOON, LAVA, KNIGHT, CANNON] = [26000021, 26000006, 26000029, 26000000, 27000000];
const PLAYER = "#PQL0008Q";
const log = BattleLogSchema.parse(topPlayerLog);
const deck = (...ids: number[]) => ids.map((id) => ({ id }));

type Battle = BattleLog[number];
function battle(changes: Partial<Battle>, own = 1, other = 0): Battle {
  const [first] = log;
  if (!first) throw new Error("empty fixture");
  const crowns = (side: Battle["team"], n: number) => side.map((p) => ({ ...p, crowns: n }));
  const { team, opponent } = { ...first, ...changes };
  return {
    ...first,
    type: "pathOfLegend",
    ...changes,
    team: crowns(team, own),
    opponent: crowns(opponent, other),
  };
}

describe("battlesFromLog (F4b FR-038)", () => {
  it("has every Path of Legends battle of the log, and no other", () => {
    expect(battlesFromLog(log, PLAYER)).toHaveLength(2);
  });

  it("knows a win from a loss and a draw, whichever side the player is on", () => {
    const [first] = log;
    if (!first) throw new Error("empty fixture");
    const swapped = { team: first.opponent, opponent: first.team };
    const won = (...of: Battle[]) => battlesFromLog(of, PLAYER).map((b) => b.won);
    expect(won(battle({}, 3, 1))).toEqual([true]);
    expect(won(battle({}, 0, 1))).toEqual([false]);
    expect(won(battle({}, 1, 1))).toEqual([false]);
    expect(won(battle(swapped, 0, 1))).toEqual([true]);
  });
});

describe("countPairs (F4b FR-038)", () => {
  it("counts each battle under the deck's win condition, once for each other card", () => {
    const pairs = countPairs([
      { deck: deck(HOG, KNIGHT), won: true },
      { deck: deck(HOG, KNIGHT, CANNON), won: false },
    ]);
    expect(pairs).toEqual([
      { winConditionId: HOG, cardId: KNIGHT, battles: 2, wins: 1 },
      { winConditionId: HOG, cardId: CANNON, battles: 1, wins: 0 },
    ]);
  });

  it("counts a deck with two win conditions under each, each beside the other", () => {
    expect(countPairs([{ deck: deck(BALLOON, LAVA), won: true }])).toEqual([
      { winConditionId: BALLOON, cardId: LAVA, battles: 1, wins: 1 },
      { winConditionId: LAVA, cardId: BALLOON, battles: 1, wins: 1 },
    ]);
  });

  it("counts nothing for a deck with none, and a card twice in a deck once", () => {
    expect(countPairs([{ deck: deck(KNIGHT, CANNON), won: true }])).toEqual([]);
    expect(countPairs([{ deck: deck(HOG, HOG, KNIGHT, KNIGHT), won: true }])).toEqual([
      { winConditionId: HOG, cardId: KNIGHT, battles: 1, wins: 1 },
    ]);
  });

  it("adds batches up, sorted, without changing what goes in", () => {
    const one = { winConditionId: LAVA, cardId: KNIGHT, battles: 2, wins: 1 };
    const two = { winConditionId: HOG, cardId: CANNON, battles: 5, wins: 5 };
    expect(addPairs([one, two, one])).toEqual([two, { ...one, battles: 4, wins: 2 }]);
    expect(one.battles).toBe(2);
  });
});
