import { beforeEach, describe, expect, it } from "vitest";
import { clearTodayTables, storeRace, todayAt } from "../support/f3";

const NOW = "2026-12-10T14:05:00.000Z";
const TAKEN = "2026-12-10T14:00:03.000Z";
const FRESH = { fetchedAt: TAKEN, stale: false };

beforeEach(clearTodayTables);

describe("the war decks panel", () => {
  it("US1 AS1: 1 deck used leaves 3, with the fetch time and the end of the war day", async () => {
    await storeRace({ takenAt: TAKEN, periodIndex: 11, decksUsed: 1 });
    expect((await todayAt(NOW)).war).toEqual({
      status: "war_day",
      decksLeft: 3,
      endsAt: "2026-12-11T10:00:00.000Z",
      ...FRESH,
    });
  });

  it("US1 AS2: all 4 decks used leaves none, and more than 4 is never negative", async () => {
    await storeRace({ takenAt: "2026-12-10T13:45:00.000Z", periodIndex: 11, decksUsed: 4 });
    expect((await todayAt(NOW)).war).toMatchObject({ status: "war_day", decksLeft: 0 });
    await storeRace({ takenAt: TAKEN, periodIndex: 11, decksUsed: 5 });
    expect((await todayAt(NOW)).war).toMatchObject({ status: "war_day", decksLeft: 0 });
  });

  it("US1 AS3: a training day gives no count or end time, and the position still shows", async () => {
    await storeRace({
      takenAt: TAKEN,
      periodType: "training",
      periodIndex: 8,
      clans: [{ fame: 100 }, { fame: 200 }],
    });
    const { war, race } = await todayAt(NOW);
    expect(war).toEqual({ status: "training", ...FRESH });
    expect(race).toMatchObject({ status: "ok", position: 2, clans: 2 });
  });

  it("US1 AS4: a change of war day between 09:45 and 10:00 UTC ends the day about 09:45", async () => {
    await storeRace({ takenAt: "2026-12-10T09:45:03.000Z", periodIndex: 10 });
    await storeRace({ takenAt: "2026-12-10T10:00:03.000Z", periodIndex: 11 });
    await storeRace({ takenAt: TAKEN, periodIndex: 11 });
    expect((await todayAt(NOW)).war).toMatchObject({ endsAt: "2026-12-11T09:45:00.000Z" });
  });

  it("uses no change of war day from more than 7 days ago", async () => {
    await storeRace({ takenAt: "2026-12-03T09:00:03.000Z", periodIndex: 3 });
    await storeRace({ takenAt: "2026-12-03T09:15:03.000Z", periodIndex: 4 });
    await storeRace({ takenAt: TAKEN, periodIndex: 11 });
    expect((await todayAt(NOW)).war).toMatchObject({ endsAt: "2026-12-11T10:00:00.000Z" });
  });

  it("US1 AS5: past the shown end, waits for the next update instead of a deck count", async () => {
    await storeRace({ takenAt: TAKEN, periodIndex: 11, decksUsed: 1 });
    expect((await todayAt("2026-12-11T09:59:59.000Z")).war.status).toBe("war_day");
    expect((await todayAt("2026-12-11T10:00:00.000Z")).war).toEqual({
      status: "waiting",
      fetchedAt: TAKEN,
      stale: true,
    });
  });

  it("is still waiting when the latest snapshot is over 7 days old", async () => {
    await storeRace({ takenAt: TAKEN, periodIndex: 11 });
    expect((await todayAt("2026-12-20T12:00:00.000Z")).war.status).toBe("waiting");
  });

  it("says there is no war data when the owner isn't in the race", async () => {
    await storeRace({ takenAt: TAKEN, periodIndex: 11, decksUsed: null });
    expect((await todayAt(NOW)).war).toEqual({ status: "not_in_race", ...FRESH });
  });

  it("marks data more than 2 hours old, keeping the figures (FR-011)", async () => {
    await storeRace({ takenAt: "2026-12-10T12:04:59.000Z", periodIndex: 11 });
    expect((await todayAt(NOW)).war).toMatchObject({ status: "war_day", stale: true });
  });

  it("ignores another clan's race, as when the configured clan changes", async () => {
    await storeRace({ takenAt: TAKEN, periodIndex: 11, clanTag: "#PQLR99" });
    expect((await todayAt(NOW)).war).toEqual({ status: "no_data" });
  });
});

describe("the race position panel", () => {
  const five = [{ fame: 4000 }, { fame: 5000 }, { fame: 4000 }, { fame: 3000 }, { fame: 2000 }];

  it("US1 AS6: two clans on 4000 behind one on 5000 are joint 2nd of 5", async () => {
    await storeRace({ takenAt: TAKEN, clans: five });
    expect((await todayAt(NOW)).race).toMatchObject({
      status: "ok",
      position: 2,
      joint: true,
      clans: 5,
      ...FRESH,
    });
  });

  it("US1 AS7: a finished clan ranks above every unfinished one", async () => {
    const clans = [...five];
    clans[4] = { fame: 2000, finishTime: "2026-12-10T09:00:00.000Z" } as (typeof five)[number];
    await storeRace({ takenAt: TAKEN, clans });
    expect((await todayAt(NOW)).race).toMatchObject({ position: 3, joint: true });
  });

  it("says the race has not started moving while every clan is on 0 fame", async () => {
    await storeRace({ takenAt: TAKEN, clans: [{ fame: 0 }, { fame: 0 }] });
    expect((await todayAt(NOW)).race).toMatchObject({ status: "not_moving", clans: 2, ...FRESH });
  });

  it("US1 AS8: in no race, both panels say so and give no figures", async () => {
    await storeRace({ takenAt: "2026-12-10T13:00:00.000Z", clans: five });
    await storeRace({ takenAt: TAKEN, periodType: "none" });
    const { war, race } = await todayAt(NOW);
    expect(war).toEqual({ status: "no_race", ...FRESH });
    expect(race).toEqual({ status: "no_race", ...FRESH });
  });
});
