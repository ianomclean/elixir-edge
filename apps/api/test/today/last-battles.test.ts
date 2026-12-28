import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import {
  clearTodayTables,
  deck,
  storeBattles,
  storeRun,
  todayAt,
  type StoredBattle,
} from "../support/f3";

// Each row of the last 5 battles (specs/006-deck-doctor-v2 FR-031).
const NOW = "2026-12-10T14:05:00.000Z";
const TIME = "2026-12-10T13:00:00.000Z";
const [HOG, GOLEM] = [26000021, 26000009];
const PICTURE = "https://api-assets.clashroyale.com/cards/300/hog.png";

beforeEach(async () => {
  await clearTodayTables();
  await storeRun("battle-sync", "2026-12-10T14:00:02.000Z", { battlesFetched: 25 });
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO card (id, name, elixir_cost, picture) VALUES (?, 'Hog Rider', 4, ?)",
    ).bind(HOG, PICTURE),
    env.DB.prepare("INSERT INTO card (id, name, elixir_cost) VALUES (?, 'Golem', 8)").bind(GOLEM),
  ]);
});

/** The one battle stored, as the screen gets it. */
async function shown(battle: Partial<StoredBattle>) {
  await storeBattles([{ time: TIME, result: "win", ...battle }]);
  const { lastBattles } = await todayAt(NOW);
  if (lastBattles.status !== "ok") throw new Error(lastBattles.status);
  return lastBattles.battles[0];
}

describe("one of the last 5 battles", () => {
  it("US4 AS6: has the crowns, mode, time, opponent's win condition and trophies", async () => {
    const battle = await shown({
      modeClass: "ladder_pol",
      crowns: [3, 1],
      trophyChange: 30,
      opponents: [deck(HOG)],
    });
    expect(battle).toEqual({
      time: TIME,
      result: "win",
      ownCrowns: 3,
      opponentCrowns: 1,
      mode: "ladder",
      trophyChange: 30,
      opponent: {
        status: "win_condition",
        card: { id: HOG, name: "Hog Rider", elixirCost: 4, picture: PICTURE },
      },
    });
  });

  it("names a deck with two win conditions after the one that costs more", async () => {
    expect((await shown({ opponents: [deck(HOG, GOLEM)] }))?.opponent).toMatchObject({
      card: { name: "Golem" },
    });
  });

  it("says when the opponent's deck has none", async () => {
    expect((await shown({}))?.opponent).toEqual({ status: "none" });
  });

  it.each([
    ["pathOfLegend", "ladder_pol", "path_of_legends"],
    ["PvP", "ladder_pol", "ladder"],
    ["riverRacePvP", "war", "war"],
    ["challenge", "other", "other"],
  ] as const)("%s is %s", async (type, modeClass, mode) => {
    expect(await shown({ type, modeClass })).toMatchObject({ mode });
  });

  it.each([
    ["a duel", { type: "riverRaceDuel", opponents: [[...deck(HOG), ...deck()]] }],
    ["a 2v2", { teammate: true, opponents: [deck(HOG), deck(HOG)] }],
    ["a boat battle", { type: "boatBattle", opponents: [deck(HOG)] }],
  ])("US4 AS7: %s names no win condition", async (_name, battle) => {
    expect((await shown(battle))?.opponent).toEqual({ status: "not_shown" });
  });

  it("US4 AS8: has no trophy change when none is stored, and 0 when it is 0", async () => {
    expect((await shown({}))?.trophyChange).toBeNull();
    expect((await shown({ time: "2026-12-10T13:30:00.000Z", trophyChange: 0 }))?.trophyChange).toBe(
      0,
    );
  });
});
