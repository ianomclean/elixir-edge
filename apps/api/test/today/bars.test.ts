import { beforeEach, describe, expect, it } from "vitest";
import { clearTodayTables, storeRace, todayAt } from "../support/f3";

// The fame bars (specs/006-deck-doctor-v2 FR-027). storeRace names clans "Test Clan 00" on, ours first.
const NOW = "2026-12-10T14:05:00.000Z";
const takenAt = "2026-12-10T14:00:03.000Z";
const bars = async () => {
  const { race } = await todayAt(NOW);
  if (race.status !== "ok" && race.status !== "not_moving") throw new Error(race.status);
  return race.bars;
};

beforeEach(clearTodayTables);

describe("the fame bars", () => {
  it("US4 AS3: have each clan's name and fame in race order, and which is ours", async () => {
    await storeRace({
      takenAt,
      clans: [{ fame: 4000 }, { fame: 5000 }, { fame: 3000 }, { fame: 1000 }, { fame: 2000 }],
    });
    expect(await bars()).toEqual([
      { name: "Test Clan 01", fame: 5000, own: false },
      { name: "Test Clan 00", fame: 4000, own: true },
      { name: "Test Clan 02", fame: 3000, own: false },
      { name: "Test Clan 04", fame: 2000, own: false },
      { name: "Test Clan 03", fame: 1000, own: false },
    ]);
  });

  it("put a finished clan first, whatever its fame", async () => {
    const finishTime = "2026-12-10T09:00:00.000Z";
    await storeRace({ takenAt, clans: [{ fame: 4000 }, { fame: 2000, finishTime }] });
    expect((await bars()).map((b) => b.own)).toEqual([false, true]);
  });

  it("US4 AS2: show on a training day, and before any clan has fame", async () => {
    await storeRace({ takenAt, periodType: "training", clans: [{ fame: 0 }, { fame: 0 }] });
    expect(await bars()).toHaveLength(2);
  });

  it("carry no clan's tag (FR-032)", async () => {
    await storeRace({ takenAt, clans: [{ fame: 1 }, { fame: 2 }] });
    expect(JSON.stringify(await todayAt(NOW))).not.toContain("#");
  });
});
