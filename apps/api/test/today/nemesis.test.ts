import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { clearTodayTables, deck, storeBattles, storeRun, todayAt } from "../support/f3";

const NOW = "2026-12-10T14:05:00.000Z";
const SYNCED = "2026-12-10T14:00:02.000Z";
const FRESH = { fetchedAt: SYNCED, stale: false };
const KNIGHT = 26000000;
const MEGA_KNIGHT = 26000055;
const HOG = 26000021;

/** `n` battles in the hours before the 10th, `losses` of them lost, against these cards. */
const against = (n: number, losses: number, cards: number[], more: object = {}) =>
  storeBattles(
    Array.from({ length: n }, (_, i) => ({
      time: new Date(Date.UTC(2026, 11, 10) - (i + 1) * 3_600_000).toISOString(),
      result: i < losses ? ("loss" as const) : ("win" as const),
      // Fillers that differ per battle, so only the named cards repeat.
      opponents: [[...cards, ...deck().map((id) => id + nextFiller++ * 8)].slice(0, 8)],
      ...more,
    })),
  );
let nextFiller = 1;

const nameCards = () =>
  env.DB.prepare("INSERT INTO card (id, name) VALUES (?, 'Mega Knight'), (?, 'Knight')")
    .bind(MEGA_KNIGHT, KNIGHT)
    .run();

beforeEach(async () => {
  await clearTodayTables();
  await storeRun("battle-sync", SYNCED, { battlesFetched: 25 });
});

describe("the nemesis panel", () => {
  it("US3 AS1: Mega Knight, 75% of 8 lost against 50% of 20 overall", async () => {
    await nameCards();
    await against(8, 6, [MEGA_KNIGHT]);
    await against(12, 4, [KNIGHT]);
    expect((await todayAt(NOW)).nemesis).toEqual({
      status: "ok",
      card: { id: MEGA_KNIGHT, name: "Mega Knight", elixirCost: null, picture: null },
      lossPercent: 75,
      losses: 6,
      battles: 8,
      overallLossPercent: 50,
      overallBattles: 20,
      ...FRESH,
    });
  });

  it("US3 AS2: a card in 5 battles, all lost, is not considered", async () => {
    await nameCards();
    await against(5, 5, [HOG]);
    await against(8, 6, [MEGA_KNIGHT]);
    await against(7, 0, []);
    expect((await todayAt(NOW)).nemesis).toMatchObject({ card: { name: "Mega Knight" } });
  });

  it("US3 AS3: gives the reason, and no card or rate, when none qualifies", async () => {
    expect((await todayAt(NOW)).nemesis).toEqual({
      status: "none",
      reason: "too_few_battles",
      ...FRESH,
    });
    await against(6, 0, [KNIGHT]);
    expect((await todayAt(NOW)).nemesis).toEqual({
      status: "none",
      reason: "none_above_overall",
      ...FRESH,
    });
  });

  it("US3 AS4: 2v2, duel and boat battles are not counted", async () => {
    await nameCards();
    await against(8, 6, [MEGA_KNIGHT]);
    await against(8, 0, []);
    const two = [deck(HOG), deck(HOG)];
    await against(9, 9, [], { type: "clanMate2v2", teammate: true, opponents: two });
    await against(9, 9, [HOG], { type: "riverRaceDuel" });
    await against(9, 9, [HOG], { type: "boatBattle" });
    expect((await todayAt(NOW)).nemesis).toMatchObject({
      card: { name: "Mega Knight" },
      battles: 8,
      overallBattles: 16,
    });
  });

  it("US3 AS5: says the name is not available rather than showing another card", async () => {
    await env.DB.prepare("INSERT INTO card (id, name) VALUES (?, 'Knight')").bind(KNIGHT).run();
    await against(8, 6, [MEGA_KNIGHT]);
    await against(8, 5, [KNIGHT]);
    await against(4, 0, []);
    expect((await todayAt(NOW)).nemesis).toEqual({ status: "name_unavailable", ...FRESH });
  });

  it("counts only the owner's battles, and only the last 30 days", async () => {
    await against(9, 9, [HOG], { ownerTag: null });
    await against(9, 9, [HOG], { time: "2026-11-10T14:04:59.000Z" });
    await against(3, 1, [KNIGHT], { time: "2026-11-10T14:05:00.000Z" });
    await against(3, 1, [KNIGHT]);
    await against(4, 0, []);
    await nameCards();
    expect((await todayAt(NOW)).nemesis).toMatchObject({
      card: { name: "Knight" },
      overallBattles: 10,
    });
  });

  it("counts every battle when there are more than one page of them", async () => {
    await nameCards();
    await against(450, 0, []);
    await against(8, 8, [MEGA_KNIGHT]);
    expect((await todayAt(NOW)).nemesis).toMatchObject({
      card: { name: "Mega Knight" },
      overallBattles: 458,
    });
  });

  it("has no data before the first battle sync", async () => {
    await clearTodayTables();
    expect((await todayAt(NOW)).nemesis).toEqual({ status: "no_data" });
  });
});
