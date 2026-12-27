import { describe, expect, it } from "vitest";
import { earnedBadges, type BadgeBattle } from "../../src/fun/badges";

const battle = (hour: number, overrides: Partial<BadgeBattle> = {}): BadgeBattle => ({
  time: new Date(Date.UTC(2026, 11, 10, hour)).toISOString(),
  result: "win",
  ownerCrowns: 1,
  ownerTrophies: 9000,
  opponentTrophies: 9300,
  ...overrides,
});
const ids = (...battles: BadgeBattle[]) => earnedBadges(battles).map((b) => b.id);

describe("the Giant-killer badge", () => {
  it("is earned by a win against 300 more trophies", () => {
    expect(earnedBadges([battle(1)])).toEqual([
      {
        id: "giant-killer",
        name: "Giant-killer",
        description: "Beat an opponent with at least 300 more trophies",
        earnedAt: "2026-12-10T01:00:00.000Z",
      },
    ]);
  });

  it.each<[string, Partial<BadgeBattle>]>([
    ["299 more trophies", { opponentTrophies: 9299 }],
    ["300 fewer trophies", { opponentTrophies: 8700 }],
    ["a loss", { result: "loss" }],
    ["a draw", { result: "draw" }],
    ["the owner's trophies unknown", { ownerTrophies: null }],
    ["the opponent's trophies unknown", { opponentTrophies: null }],
    ["both unknown", { ownerTrophies: null, opponentTrophies: null }],
  ])("is not earned by %s", (_name, overrides) => {
    expect(ids(battle(1, overrides))).toEqual([]);
  });

  it("counts an owner on 0 trophies", () => {
    expect(ids(battle(1, { ownerTrophies: 0, opponentTrophies: 300 }))).toEqual(["giant-killer"]);
  });

  it("is dated by the first battle that earns it, whatever order they come in", () => {
    const battles = [battle(3), battle(2), battle(1, { opponentTrophies: 9000 })];
    expect(earnedBadges(battles)).toMatchObject([{ earnedAt: "2026-12-10T02:00:00.000Z" }]);
  });

  it("comes after the other badges, which still work", () => {
    const battles = [1, 2, 3, 4, 5].map((hour) => battle(hour, { ownerCrowns: 3 }));
    expect(ids(...battles)).toEqual(["clean-sweep", "hot-streak", "giant-killer"]);
  });
});
