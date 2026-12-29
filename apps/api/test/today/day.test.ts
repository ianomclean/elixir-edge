import { beforeEach, describe, expect, it } from "vitest";
import { OWNER_TAG } from "../support/f2";
import {
  clearTodayTables,
  countingDb,
  storeBattles,
  storeProfile,
  storeRun,
  todayAt,
  type StoredBattle,
} from "../support/f3";

const NOW = "2026-12-10T14:05:00.000Z";
const SYNCED = "2026-12-10T14:00:02.000Z";
const FRESH = { fetchedAt: SYNCED, stale: false };

const at = (time: string, result: StoredBattle["result"], more: Partial<StoredBattle> = {}) => ({
  time: `2026-12-${time}:00.000Z`,
  result,
  ...more,
});

beforeEach(async () => {
  await clearTodayTables();
  await storeRun("battle-sync", SYNCED, { battlesFetched: 25 });
});

describe("the record since midnight", () => {
  it("US2 AS1: 3 wins and 2 losses since midnight UK time are 5 battles", async () => {
    await storeBattles([
      at("09T23:59", "loss"),
      at("10T00:00", "win"),
      at("10T08:00", "win", { type: "riverRacePvP" }),
      at("10T09:00", "loss", { type: "challenge" }),
      at("10T10:00", "loss", { type: "clanMate2v2", teammate: true }),
      at("10T11:00", "win"),
    ]);
    expect((await todayAt(NOW)).record).toEqual({
      status: "ok",
      wins: 3,
      losses: 2,
      draws: 0,
      battles: 5,
      ...FRESH,
    });
  });

  it("US2 AS2: in summer, 23:01 UTC the evening before counts as today and 22:59 doesn't", async () => {
    await storeBattles([
      { time: "2026-07-09T22:59:00.000Z", result: "loss" },
      { time: "2026-07-09T23:01:00.000Z", result: "win" },
    ]);
    expect((await todayAt("2026-07-10T12:00:00.000Z")).record).toMatchObject({
      wins: 1,
      losses: 0,
      battles: 1,
    });
  });

  it.each([
    // [now, the first moment of that UK day]
    ["forward", "2026-03-29T12:00:00.000Z", "2026-03-29T00:00:00.000Z"],
    ["back", "2026-10-25T12:00:00.000Z", "2026-10-24T23:00:00.000Z"],
  ])("counts the whole day on which the clocks go %s (SC-003)", async (_name, now, start) => {
    await storeBattles([
      { time: new Date(Date.parse(start) - 1).toISOString(), result: "loss" },
      { time: start, result: "win" },
    ]);
    expect((await todayAt(now)).record).toMatchObject({ wins: 1, losses: 0, battles: 1 });
  });

  it("counts a duel once and draws apart from wins and losses (FR-008)", async () => {
    const duel = Array.from({ length: 24 }, (_, i) => 26_000_000 + i);
    await storeBattles([
      at("10T08:00", "win", { type: "riverRaceDuel", ownerCards: duel, opponents: [duel] }),
      at("10T09:00", "draw"),
    ]);
    expect((await todayAt(NOW)).record).toMatchObject({ wins: 1, losses: 0, draws: 1, battles: 2 });
  });

  it("US2 AS6: a battle between two clanmates affects none of the owner's figures", async () => {
    await storeBattles([at("10T12:00", "win", { ownerTag: null })]);
    const { record, lastBattles } = await todayAt(NOW);
    expect(record).toMatchObject({ battles: 0 });
    expect(lastBattles).toMatchObject({ battles: [] });
  });

  it("US2 AS7: no battles since midnight is a record of 0 battles, not missing data", async () => {
    await storeBattles([at("09T12:00", "win")]);
    expect((await todayAt(NOW)).record).toMatchObject({ status: "ok", battles: 0 });
  });
});

describe("when battles were fetched (FR-011)", () => {
  it("is the latest run that read a battle log, whatever happened after", async () => {
    await storeRun("battle-sync", "2026-12-10T14:01:00.000Z", { outcome: "failed" });
    await storeRun("member-battle-sync", "2026-12-10T14:02:00.000Z", { battlesFetched: 100 });
    const { record, lastBattles } = await todayAt(NOW);
    expect(record).toMatchObject(FRESH);
    expect(lastBattles).toMatchObject(FRESH);
  });

  it("marks battles out of date after 2 hours without one", async () => {
    expect((await todayAt("2026-12-10T16:00:03.000Z")).record).toMatchObject({ stale: true });
  });

  it("is missing on the first day of use, and so are the figures", async () => {
    await clearTodayTables();
    const { record, lastBattles } = await todayAt(NOW);
    expect(record).toEqual({ status: "no_data" });
    expect(lastBattles).toEqual({ status: "no_data" });
  });
});

describe("the last 5 battles", () => {
  it("US2 AS5: are the owner's 5 most recent, newest first, whatever day they were played", async () => {
    await storeBattles([
      at("08T10:00", "win"),
      at("10T09:00", "draw"),
      at("07T10:00", "win"),
      at("09T10:00", "loss"),
      at("10T12:00", "win"),
      at("09T09:00", "loss"),
      at("10T13:00", "win", { ownerTag: null }),
    ]);
    const { lastBattles } = await todayAt(NOW);
    expect(lastBattles).toMatchObject({ status: "ok", ...FRESH });
    expect(lastBattles.status === "ok" && lastBattles.battles.map((b) => b.result)).toEqual([
      "win",
      "draw",
      "loss",
      "loss",
      "win",
    ]);
  });

  it("are fewer when fewer are stored (FR-009)", async () => {
    await storeBattles([at("10T09:00", "loss")]);
    expect((await todayAt(NOW)).lastBattles).toMatchObject({
      battles: [{ result: "loss" }],
    });
  });
});

describe("trophies", () => {
  it("US2 AS3: 6,500 before midnight and 6,560 now is up 60", async () => {
    await storeProfile("2026-12-09T23:30:00.000Z", 6500);
    await storeProfile("2026-12-10T00:00:01.000Z", 6530);
    await storeProfile("2026-12-10T14:00:01.000Z", 6560);
    expect((await todayAt(NOW)).trophies).toEqual({
      status: "ok",
      trophies: 6560,
      change: 60,
      fetchedAt: "2026-12-10T14:00:01.000Z",
      stale: false,
    });
  });

  it("US2 AS4: gives no change without a snapshot in the 2 hours before midnight", async () => {
    await storeProfile("2026-12-09T21:59:59.000Z", 6500);
    await storeProfile("2026-12-10T14:00:01.000Z", 6560);
    expect((await todayAt(NOW)).trophies).toMatchObject({ trophies: 6560, change: null });
  });

  it("gives no change on the first day of use", async () => {
    await storeProfile("2026-12-10T14:00:01.000Z", 6560);
    expect((await todayAt(NOW)).trophies).toMatchObject({ change: null });
  });

  it("can go down, and uses UK midnight in summer", async () => {
    await storeProfile("2026-07-09T22:30:00.000Z", 6500);
    await storeProfile("2026-07-09T23:30:00.000Z", 6400);
    expect((await todayAt("2026-07-09T23:31:00.000Z")).trophies).toMatchObject({ change: -100 });
  });

  it("ignores another player's snapshots", async () => {
    await storeProfile("2026-12-10T14:00:01.000Z", 6560, "#PQL00028");
    expect((await todayAt(NOW)).trophies).toEqual({ status: "no_data" });
  });
});

describe("rows read (SC-009)", () => {
  it("stay low with a month of clanmates' battles stored", async () => {
    const day = (i: number) => new Date(Date.parse(NOW) - i * 3_600_000).toISOString();
    await storeBattles(
      Array.from({ length: 600 }, (_, i) => ({
        time: day(i),
        result: "win" as const,
        ownerTag: i % 20 === 0 ? OWNER_TAG : null,
      })),
    );
    const { db, rowsRead } = countingDb();
    const { record } = await todayAt(NOW, db);
    expect(record).toMatchObject({ status: "ok", battles: 1 });
    // 30 of the owner's battles, a few rows each, and the last 5 with their decks; the 570 clanmates' battles must not be read.
    expect(rowsRead()).toBeGreaterThan(0);
    expect(rowsRead()).toBeLessThan(450);
  });
});
