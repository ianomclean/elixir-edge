import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { normaliseRace, storeRaceSnapshot } from "../../src/ingest/river-race";
import { CurrentRiverRaceSchema } from "../../src/ingest/schemas";
import colosseumText from "../fixtures/currentriverrace.json?raw";
import trainingText from "../fixtures/currentriverrace-training.json?raw";
import { CLAN_TAG, clearF2Tables } from "../support/f2";
import { count } from "../support/sync";

// US1 AS 1, 2: a race snapshot holds clan-level figures for every clan and per-member figures for
// the synced clan's participants only, with no names (FR-007, FR-008, research.md R8).
const T = "2026-12-10T12:00:00.000Z";
const race = (text: string) => CurrentRiverRaceSchema.parse(JSON.parse(text));
const colosseum = race(colosseumText);
const training = race(trainingText);

beforeEach(clearF2Tables);

describe("normaliseRace", () => {
  it("holds the period and each clan's tag, name, fame, decks used today and finish time", () => {
    const rows = normaliseRace(training, CLAN_TAG, T);
    expect(rows.snapshot).toEqual({
      clanTag: CLAN_TAG,
      takenAt: T,
      periodType: "training",
      periodIndex: 7,
    });
    expect(rows.clans).toHaveLength(5);
    expect(rows.clans[0]).toEqual({
      clanTag: CLAN_TAG,
      name: "Test Clan 01",
      fame: 50600,
      decksUsedToday: 1 + 2 + 3,
      finishTime: null,
    });
    // The first other clan finished; the placeholder time of the rest means "not finished".
    expect(rows.clans[1]).toMatchObject({
      decksUsedToday: 6,
      finishTime: "2026-12-09T10:30:00.000Z",
    });
    expect(rows.clans.slice(2).map((c) => c.finishTime)).toEqual([null, null, null]);
  });

  it("holds four clans for the colosseum fixture, and its period", () => {
    const rows = normaliseRace(colosseum, CLAN_TAG, T);
    expect(rows.snapshot).toMatchObject({ periodType: "colosseum", periodIndex: 32 });
    expect(rows.clans.map((c) => c.clanTag)).toEqual([
      CLAN_TAG,
      "#PQL0002R",
      "#PQL0002V",
      "#PQL00089",
    ]);
  });

  it("holds the synced clan's participants only: tag, fame, decks used today and this race", () => {
    const rows = normaliseRace(training, CLAN_TAG, T);
    expect(rows.participants).toEqual([
      { tag: "#PQL0002L", fame: 100, decksUsedToday: 1, decksUsed: 1 },
      { tag: "#PQL0002Q", fame: 200, decksUsedToday: 2, decksUsed: 2 },
      { tag: "#PQL0002G", fame: 300, decksUsedToday: 3, decksUsed: 3 },
    ]);
  });

  it("never holds a participant name or another clan's participant tag", () => {
    const text = JSON.stringify(normaliseRace(training, CLAN_TAG, T));
    expect(text).not.toMatch(/Test Player/);
    const others = training.clans.flatMap((c) => c.participants.map((p) => p.tag));
    for (const tag of others) expect(text).not.toContain(tag);
  });

  it("reads a missing decksUsedToday as 0 and a missing period index as null", () => {
    const bare = race(trainingText);
    delete bare.periodIndex;
    for (const p of bare.clan.participants) delete p.decksUsedToday;
    const rows = normaliseRace(bare, CLAN_TAG, T);
    expect(rows.snapshot.periodIndex).toBeNull();
    expect(rows.participants.every((p) => p.decksUsedToday === 0)).toBe(true);
  });
});

describe("storeRaceSnapshot", () => {
  it("stores a snapshot with its clans and participants", async () => {
    expect(await storeRaceSnapshot(env.DB, normaliseRace(training, CLAN_TAG, T))).toBe(true);
    expect(await count("race_snapshot")).toBe(1);
    expect(await count("race_clan")).toBe(5);
    expect(await count("race_participant")).toBe(3);
  });

  it("stores the same snapshot once", async () => {
    await storeRaceSnapshot(env.DB, normaliseRace(training, CLAN_TAG, T));
    expect(await storeRaceSnapshot(env.DB, normaliseRace(training, CLAN_TAG, T))).toBe(false);
    expect(await count("race_snapshot")).toBe(1);
    expect(await count("race_clan")).toBe(5);
  });

  it("appends a later snapshot", async () => {
    await storeRaceSnapshot(env.DB, normaliseRace(training, CLAN_TAG, T));
    await storeRaceSnapshot(env.DB, normaliseRace(colosseum, CLAN_TAG, "2026-12-10T12:15:00.000Z"));
    expect(await count("race_snapshot")).toBe(2);
    expect(await count("race_clan")).toBe(9);
  });

  it("stores a none snapshot with no clans", async () => {
    await storeRaceSnapshot(env.DB, {
      snapshot: { clanTag: CLAN_TAG, takenAt: T, periodType: "none", periodIndex: null },
      clans: [],
      participants: [],
    });
    expect(await count("race_snapshot", "period_type = 'none'")).toBe(1);
  });
});
