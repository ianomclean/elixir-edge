import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { normaliseProfile, storeSnapshot } from "../../src/ingest/profile";
import { PlayerSchema } from "../../src/ingest/schemas";
import playerJson from "../fixtures/player.json";
import { clearSyncTables, count } from "../support/sync";

const player = PlayerSchema.parse(playerJson);
const T1 = "2026-12-10T12:00:00.000Z";
const T2 = "2026-12-10T12:30:00.000Z";

async function snapshots() {
  const { results } = await env.DB.prepare("SELECT * FROM profile_snapshot ORDER BY id").all();
  return results;
}

beforeEach(async () => {
  await clearSyncTables();
});

describe("normaliseProfile", () => {
  it("holds trophies, best trophies, Path of Legends position, card levels and the current deck (US3 AS 1)", () => {
    const row = normaliseProfile(player, T1);
    expect(row).toMatchObject({
      playerTag: "#PQL00000",
      takenAt: T1,
      trophies: playerJson.trophies,
      bestTrophies: playerJson.bestTrophies,
      polLeagueNumber: 1,
      polTrophies: 0,
      polRank: null,
    });
    expect(row.cards).toHaveLength(playerJson.cards.length);
    row.cards.forEach((card, i) => {
      const from = playerJson.cards[i] as {
        id: number;
        level: number;
        maxLevel: number;
        evolutionLevel?: number;
      };
      expect(card).toEqual({
        id: from.id,
        level: from.level,
        maxLevel: from.maxLevel,
        evolutionLevel: from.evolutionLevel ?? null,
      });
    });
    expect(row.currentDeck).toHaveLength(8);
    expect(row.currentDeck[0]).toEqual({
      id: playerJson.currentDeck[0]?.id,
      level: playerJson.currentDeck[0]?.level,
      maxLevel: playerJson.currentDeck[0]?.maxLevel,
      evolutionLevel: 1,
      slot: "evolution",
      position: 0,
    });
    expect(row.currentDeck.map((c) => c.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("uses nulls when the player has no Path of Legends season result", () => {
    const row = normaliseProfile({ ...player, currentPathOfLegendSeasonResult: undefined }, T1);
    expect(row).toMatchObject({ polLeagueNumber: null, polTrophies: null, polRank: null });
  });

  it("stores no name or clan", () => {
    const out = JSON.stringify(normaliseProfile(player, T1));
    expect(out).not.toContain(playerJson.name);
    expect(out).not.toContain(playerJson.clan.name);
    expect(out).not.toContain(playerJson.clan.tag);
    expect(out).not.toMatch(/"name"|"clan"|iconUrls/);
  });
});

describe("storeSnapshot", () => {
  it("appends a later snapshot and never changes an earlier one (US3 AS 2, FR-008)", async () => {
    expect(await storeSnapshot(env.DB, normaliseProfile(player, T1))).toBe(true);
    const [first] = await snapshots();
    expect(first).toMatchObject({
      player_tag: "#PQL00000",
      taken_at: T1,
      trophies: playerJson.trophies,
    });

    const later = normaliseProfile({ ...player, trophies: player.trophies + 30 }, T2);
    expect(await storeSnapshot(env.DB, later)).toBe(true);
    const rows = await snapshots();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(first);
    expect(rows[1]).toMatchObject({ taken_at: T2, trophies: playerJson.trophies + 30 });
  });

  it("keeps one row when the same snapshot time is stored twice (replay)", async () => {
    await storeSnapshot(env.DB, normaliseProfile(player, T1));
    const before = await snapshots();
    expect(await storeSnapshot(env.DB, normaliseProfile({ ...player, trophies: 1 }, T1))).toBe(
      false,
    );
    expect(await count("profile_snapshot")).toBe(1);
    expect(await snapshots()).toEqual(before);
  });

  it("stores the deck and cards as JSON in the data-model shapes", async () => {
    await storeSnapshot(env.DB, normaliseProfile(player, T1));
    const row = await env.DB.prepare("SELECT current_deck, cards FROM profile_snapshot").first<{
      current_deck: string;
      cards: string;
    }>();
    expect(JSON.parse(row?.current_deck ?? "")).toEqual(normaliseProfile(player, T1).currentDeck);
    expect(JSON.parse(row?.cards ?? "")).toEqual(normaliseProfile(player, T1).cards);
  });
});
