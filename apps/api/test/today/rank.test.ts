import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { CLAN_TAG } from "../support/f2";
import { clearTodayTables, todayAt } from "../support/f3";

const NOW = "2026-12-10T14:05:00.000Z";
const LATEST = "2026-12-10T13:45:02.000Z";
const FRESH = { fetchedAt: LATEST, stale: false };

const store = (fetchedAt: string, rank: number | null, clanTag = CLAN_TAG) =>
  env.DB.prepare("INSERT INTO clan_ranking VALUES (?, ?, ?, 999)")
    .bind(clanTag, fetchedAt, rank)
    .run();
const ukRank = async (now = NOW) => (await todayAt(now)).ukRank;

beforeEach(clearTodayTables);

describe("the UK rank panel", () => {
  it("US4 AS1: 121st before midnight and 119th now is up 2", async () => {
    await store("2026-12-09T22:45:02.000Z", 130);
    await store("2026-12-09T23:45:02.000Z", 121);
    await store("2026-12-10T00:45:02.000Z", 125);
    await store(LATEST, 119);
    expect(await ukRank()).toEqual({
      status: "ok",
      rank: 119,
      clansListed: 999,
      movement: { direction: "up", places: 2 },
      ...FRESH,
    });
  });

  it("US4 AS2: not listed gives the number listed and no movement", async () => {
    await store("2026-12-09T23:45:02.000Z", 990);
    await store(LATEST, null);
    expect(await ukRank()).toEqual({ status: "not_listed", clansListed: 999, ...FRESH });
  });

  it("US4 AS3: listed now but not before midnight is new on the list", async () => {
    await store("2026-12-09T23:45:02.000Z", null);
    await store(LATEST, 990);
    expect(await ukRank()).toMatchObject({ movement: { direction: "new" } });
  });

  it("US4 AS4: gives no movement without a fetch in the 2 hours before midnight", async () => {
    await store("2026-12-09T21:45:02.000Z", 121);
    await store(LATEST, 119);
    expect(await ukRank()).toMatchObject({ rank: 119, movement: null });
  });

  it("uses UK midnight in summer", async () => {
    await store("2026-07-09T22:45:02.000Z", 121);
    await store("2026-07-09T23:45:02.000Z", 119);
    expect(await ukRank("2026-07-10T00:00:00.000Z")).toMatchObject({ movement: { places: 2 } });
  });

  it("ignores the ranks of a clan configured before", async () => {
    await store("2026-12-09T23:45:02.000Z", 50, "#PQLR99");
    await store(LATEST, 119);
    expect(await ukRank()).toMatchObject({ rank: 119, movement: null });
  });

  it("marks a rank more than 2 hours old", async () => {
    await store("2026-12-10T12:04:59.000Z", 119);
    expect(await ukRank()).toMatchObject({ rank: 119, stale: true });
  });
});
