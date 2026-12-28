import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockAccessCerts } from "../support/access";
import { ARCHERS, BALLOON, GOLEM, HOG, MINIONS, ONE_AIR } from "../support/doctor-deck";
import { clearTodayTables, deck } from "../support/f3";
import { storeDoctorBattles, times } from "../support/f4";
import {
  claimsIn,
  countedAndListed,
  getLadderDeck,
  storeCardList,
  storeCollection,
} from "../support/f4b";
import { clearTopDecks } from "../support/top-decks";

// The Ladder deck's swaps, through D1 (specs/006-deck-doctor-v2 US2).
const SAMPLED_AT = "2026-01-01T07:15:00.000Z";

beforeEach(async () => {
  await clearTodayTables();
  await clearTopDecks();
  await storeCardList();
  mockAccessCerts();
  await storeDoctorBattles([
    ...times(7, { own: ONE_AIR, opponents: [deck(BALLOON)], result: "loss" }),
    ...times(3, { own: ONE_AIR, opponents: [deck(BALLOON)] }),
    ...times(10, { own: ONE_AIR, result: "loss" }),
    ...times(14, { own: ONE_AIR }),
    ...times(9, { own: ONE_AIR, opponents: [deck(BALLOON)], mode: "war" }),
  ]);
  await storeCollection([
    { id: ARCHERS, below: 2, maxLevel: 14 },
    { id: MINIONS, below: 1 },
  ]);
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** Stores a complete sample, and top players' battles with a win condition and a card. */
const storePairs = (
  ...pairs: [winCondition: number, card: number, battles: number, wins: number][]
) =>
  env.DB.batch([
    env.DB.prepare("INSERT INTO top_deck_sample VALUES (?, 0, 141)").bind(SAMPLED_AT),
    ...pairs.map((pair) =>
      env.DB.prepare("INSERT INTO top_deck_pair VALUES (?, 0, ?, ?, ?, ?)").bind(
        SAMPLED_AT,
        ...pair,
      ),
    ),
  ]);

describe("GET /api/deck-doctor/ladder: swaps", () => {
  it("US2 AS1: gives the card in at its latest level, and reasons with the ladder battles only", async () => {
    const { swaps, deck: id } = await getLadderDeck();
    expect(swaps.battles).toBe(34);
    expect(swaps.items.map((i) => [i.in.name, i.in.level])).toEqual([
      ["Minions", 15],
      ["Archers", 14],
    ]);
    expect(swaps.items[0]?.reasons.map((r) => r.text).slice(0, 2)).toEqual([
      "Only 1 of your cards hits air",
      "You lost 70% of 10 battles against Balloon, against 50% overall",
    ]);
    const claims = claimsIn(swaps);
    expect(claims.length).toBeGreaterThan(3);
    for (const { counted, listed } of await countedAndListed(claims, id, "ladder_pol"))
      expect(listed).toBe(counted);
  });

  it("US2 AS16, US2 AS21: ranks by top players' rate and marks an old sample", async () => {
    await storePairs([HOG, ARCHERS, 60, 35], [HOG, MINIONS, 80, 41]);
    const [first] = (await getLadderDeck()).swaps.items;
    expect(first?.in.name).toBe("Archers");
    expect(first?.reasons.find((r) => r.kind === "topPlayers")).toMatchObject({
      text: "Top players: 58% win, n=60",
      sample: { sampledAt: SAMPLED_AT, outOfDate: true, winCondition: { name: "Hog Rider" } },
    });
  });

  it("US2 AS18: doesn't count battles of decks with another win condition", async () => {
    await storePairs([GOLEM, ARCHERS, 60, 60]);
    const { items } = (await getLadderDeck()).swaps;
    expect(items[0]?.in.name).toBe("Minions");
    expect(items.flatMap((i) => i.reasons).some((r) => r.kind === "topPlayers")).toBe(false);
  });

  it("US2 AS9: is the same twice", async () => {
    expect((await getLadderDeck()).swaps).toEqual((await getLadderDeck()).swaps);
  });
});
