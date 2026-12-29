import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockAccessCerts } from "../support/access";
import { ARCHERS, HOG, LOG, MINIONS, ONE_AIR, swapped } from "../support/doctor-deck";
import { clearTodayTables, storeRace } from "../support/f3";
import { storeDoctorBattles, times, type DoctorBattle } from "../support/f4";
import {
  claimsIn,
  countedAndListed,
  getWar,
  getWithoutToken,
  namesOf,
  storeCardList,
  storeCollection,
} from "../support/f4b";
import { clearTopDecks } from "../support/top-decks";

// Thursday 10 December 2026, the first day but one of the war days: the week began on Sunday 6th at
// 09:45, when the clan's race index changed to a multiple of 7.
const NOW = "2026-12-10T14:00:00.000Z";
const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7];
/** Synthetic decks of cards that are on no list and in no other deck. */
const deckOf = (n: number) => EIGHT.map((i) => 90_000_000 + n * 10 + i);
const war = (day: string, own: DoctorBattle["own"], more: DoctorBattle = {}): DoctorBattle => ({
  mode: "war",
  type: "riverRacePvP",
  time: `2026-12-${day}:00.000Z`,
  ...(own ? { own } : {}),
  ...more,
});

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(NOW), toFake: ["Date"] });
  await clearTodayTables();
  await clearTopDecks();
  await storeCardList();
  mockAccessCerts();
  await storeRace({ takenAt: "2026-12-10T09:45:00.000Z", periodIndex: 31 });
  await storeRace({ takenAt: "2026-12-10T10:00:00.000Z", periodIndex: 32 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const rate = async (n: number) => (await getWar()).decks.find((d) => d.number === n)?.winRate;

describe("GET /api/deck-doctor/war", () => {
  it("US3 AS1: gives 4 decks by number, with 32 different cards and none shared", async () => {
    await storeDoctorBattles([1, 2, 3, 4].map((n) => war(`07T1${String(n)}:00`, deckOf(n))));
    const { week, decks, shared, differentCards } = await getWar();
    expect(week).toBe("this");
    expect(decks.map((d) => [d.number, d.cards[0]?.id])).toEqual(
      [1, 2, 3, 4].map((n) => [n, deckOf(n)[0]]),
    );
    expect(shared).toEqual([]);
    expect(differentCards).toBe(32);
  });

  it("US3 AS2: names a card in two decks, and counts 31", async () => {
    await storeDoctorBattles([
      war("07T11:00", [LOG, ...deckOf(1).slice(1)]),
      war("07T12:00", deckOf(2)),
      war("07T13:00", [LOG, ...deckOf(3).slice(1)]),
      war("07T14:00", deckOf(4)),
    ]);
    expect(await getWar()).toMatchObject({
      shared: [{ card: { name: "The Log" }, decks: [1, 3] }],
      differentCards: 31,
    });
  });

  it("US3 AS3: gives last week's decks until this week has a battle, and none older", async () => {
    await storeDoctorBattles([
      war("06T09:44", deckOf(1)),
      war("02T11:00", deckOf(2)),
      { ...war("01T11:00", deckOf(3)), time: "2026-11-29T09:44:00.000Z" },
    ]);
    const last = await getWar();
    expect(last.week).toBe("last");
    expect(last.decks.map((d) => d.cards[0]?.id)).toEqual([deckOf(2)[0], deckOf(1)[0]]);
    await storeDoctorBattles([war("06T09:45", deckOf(4))]);
    const now = await getWar();
    expect(now.week).toBe("this");
    expect(now.decks.map((d) => d.cards[0]?.id)).toEqual([deckOf(4)[0]]);
  });

  it("US3 AS4: lists a duel's 3 decks, and counts it in no win rate", async () => {
    await storeDoctorBattles([
      ...times(5, war("07T11:00", deckOf(1))),
      war("07T12:00", [1, 2, 3].flatMap(deckOf), { type: "riverRaceDuel", result: "loss" }),
    ]);
    expect((await getWar()).decks).toHaveLength(3);
    expect(await rate(1)).toMatchObject({ winPercent: 100, battles: 5 });
    expect(await rate(2)).toEqual({ status: "too_few", battles: 0, needed: 5 });
  });

  it("US3 AS5: lists only the latest version of an edited deck", async () => {
    await storeDoctorBattles([
      war("07T11:00", deckOf(1)),
      war("07T12:00", [LOG, ...deckOf(1).slice(1)]),
    ]);
    const { decks } = await getWar();
    expect(decks).toHaveLength(1);
    expect(decks[0]?.cards[0]?.name).toBe("The Log");
  });

  it("US3 AS6: knows which were played since the war day began at 09:45", async () => {
    await storeDoctorBattles([war("10T09:44", deckOf(1)), war("10T09:45", deckOf(2))]);
    expect((await getWar()).decks.map((d) => d.playedToday)).toEqual([false, true]);
  });

  it("says nothing of today on a training day", async () => {
    await storeRace({
      takenAt: "2026-12-10T13:30:00.000Z",
      periodIndex: 35,
      periodType: "training",
    });
    await storeDoctorBattles([war("10T13:45", deckOf(1))]);
    expect((await getWar()).decks.map((d) => d.playedToday)).toEqual([null]);
  });

  it("US3 AS7: suggests the next best card when the best is in another deck", async () => {
    await storeCollection([ARCHERS, { id: MINIONS, below: 1 }]);
    await storeDoctorBattles([war("07T11:00", ONE_AIR), war("07T12:00", deckOf(2))]);
    const best = async () => namesOf((await getWar()).decks[0]?.swaps.items.map((i) => i.in) ?? []);
    expect(await best()).toEqual(["Archers", "Minions"]);
    await storeDoctorBattles([war("07T13:00", [ARCHERS, ...deckOf(3).slice(1)])]);
    expect(await best()).toEqual(["Minions"]);
  });

  it("US3 AS9: gives only the number played below 5", async () => {
    await storeDoctorBattles(times(3, war("07T11:00", deckOf(1))));
    expect(await rate(1)).toEqual({ status: "too_few", battles: 3, needed: 5 });
  });

  it("US3 AS10, US3 AS11: selects the lowest rate from 5 battles, else the first with a swap", async () => {
    await storeCollection([ARCHERS]);
    await storeDoctorBattles([war("07T11:00", deckOf(1)), war("07T12:00", ONE_AIR)]);
    expect((await getWar()).selected).toBe(2);
    await storeDoctorBattles([
      ...times(5, war("08T11:00", deckOf(1))),
      ...times(5, war("08T12:00", deckOf(3), { result: "loss" })),
    ]);
    expect((await getWar()).selected).toBe(3);
  });

  it("counts every stored single war battle of a deck, and no ladder one, as its evidence does (SC-002)", async () => {
    await storeDoctorBattles([
      ...times(4, war("07T11:00", ONE_AIR)),
      ...times(3, war("01T11:00", ONE_AIR, { result: "loss" })),
      ...times(6, { own: ONE_AIR, time: "2026-12-07T10:30:00.000Z" }),
    ]);
    const [first] = (await getWar()).decks;
    expect(first?.winRate).toMatchObject({ battles: 7, winPercent: 57 });
    expect(first?.winCondition?.id).toBe(HOG);
    const claims = claimsIn(first);
    expect(claims.length).toBeGreaterThan(0);
    for (const { counted, listed } of await countedAndListed(claims, first?.deck ?? "", "war"))
      expect(listed).toBe(counted);
  });

  it("has no decks before the first war battle", async () => {
    await storeDoctorBattles([{ own: swapped(), time: "2026-12-07T11:00:00.000Z" }]);
    expect(await getWar()).toMatchObject({ decks: [], shared: [], differentCards: 0 });
  });

  it("never reads another clan's race", async () => {
    await clearTodayTables();
    await storeRace({ takenAt: "2026-12-10T13:00:00.000Z", periodIndex: 33, clanTag: "#PQL0009P" });
    await storeDoctorBattles([war("10T13:45", deckOf(1))]);
    expect((await getWar()).decks[0]?.playedToday).toBeNull();
  });

  it("is refused without an Access token, and never cached", async () => {
    const refused = await getWithoutToken("/api/deck-doctor/war");
    expect(refused.status).toBe(403);
    expect(refused.headers.get("cache-control")).toBe("no-store");
  });
});
