import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockAccessCerts } from "../support/access";
import {
  ARROWS,
  BALLOON,
  BARREL,
  GOLEM,
  HOG,
  KNIGHT,
  LOG,
  MINIONS,
  ONE_AIR,
  PRINCE,
  swapped,
} from "../support/doctor-deck";
import { clearTodayTables, deck } from "../support/f3";
import { storeDoctorBattles, times } from "../support/f4";
import {
  claimsIn,
  countedAndListed,
  getLadder,
  getLadderDeck,
  getWithoutToken,
  namesOf,
  storeCardList,
  storeCollection,
} from "../support/f4b";
import { clearTopDecks } from "../support/top-decks";

const [LOSS, WIN] = ["loss" as const, "win" as const];

beforeEach(async () => {
  await clearTodayTables();
  await clearTopDecks();
  await storeCardList();
  mockAccessCerts();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/deck-doctor/ladder: the deck", () => {
  it("US1 AS1: shows the deck used 30 times in the last 50, 8 cards with cost and level", async () => {
    await storeDoctorBattles([
      ...times(10, { own: swapped([KNIGHT, PRINCE]) }),
      ...times(20, { own: swapped([KNIGHT, PRINCE]) }),
      ...times(30, { own: ONE_AIR.map((id) => ({ id, below: 1 })) }),
    ]);
    const { cards, used, of, winCondition } = await getLadderDeck();
    expect([used, of]).toEqual([30, 50]);
    expect(winCondition?.name).toBe("Hog Rider");
    expect(cards).toHaveLength(8);
    expect(cards[0]).toEqual({
      id: KNIGHT,
      name: "Knight",
      elixirCost: 3,
      picture: null,
      slot: null,
      level: 15,
    });
  });

  it("US1 AS2: shows the one played most recently when two tie", async () => {
    await storeDoctorBattles([
      ...times(25, { own: ONE_AIR }),
      ...times(25, { own: swapped([KNIGHT, PRINCE]) }),
    ]);
    expect(namesOf((await getLadderDeck()).cards)).toContain("Prince");
  });

  it("keeps the order of the deck's latest battle (FR-019)", async () => {
    const turned = ONE_AIR.toReversed();
    await storeDoctorBattles([{ own: ONE_AIR }, { own: turned }]);
    expect((await getLadderDeck()).cards.map((c) => c.id)).toEqual(turned);
  });

  it("shows levels from the latest collection on the game's scale, else from the battle (FR-011)", async () => {
    await storeDoctorBattles([{ own: ONE_AIR.map((id) => ({ id, below: 3 })) }]);
    await storeCollection([{ id: HOG, below: 9 }], "2026-12-01T09:00:00.000Z");
    await storeCollection([{ id: HOG, below: 1, maxLevel: 14 }]);
    const { cards } = await getLadderDeck();
    expect(cards.find((c) => c.id === HOG)?.level).toBe(15);
    expect(cards.find((c) => c.id === KNIGHT)?.level).toBe(13);
  });

  it("says so before the first ladder battle", async () => {
    await storeDoctorBattles([{ mode: "war", own: ONE_AIR }]);
    expect((await getLadder()).deck).toBeNull();
  });
});

describe("GET /api/deck-doctor/ladder: its figures", () => {
  it("US1 AS3: gives the win rate over every stored ladder battle with the deck", async () => {
    await storeDoctorBattles([
      ...times(15, { own: ONE_AIR, result: LOSS }),
      ...times(19, { own: ONE_AIR, result: WIN }),
      ...times(9, { own: ONE_AIR, result: WIN, mode: "war" }),
    ]);
    const { winRate, range } = await getLadderDeck();
    expect(winRate).toEqual({ status: "ok", winPercent: 56, battles: 34, claim: "battles" });
    expect(range?.battles).toBe(34);
  });

  it("US1 AS4: gives only the number played and needed below 5", async () => {
    await storeDoctorBattles(times(4, { own: ONE_AIR }));
    expect((await getLadderDeck()).winRate).toEqual({ status: "too_few", battles: 4, needed: 5 });
  });

  it("US1 AS5: gives Balloon's 70% of 10 beside the deck's 50%, and exactly those 10 battles", async () => {
    await storeDoctorBattles([
      ...times(7, { own: ONE_AIR, opponents: [deck(BALLOON)], result: LOSS }),
      ...times(3, { own: ONE_AIR, opponents: [deck(BALLOON)], result: WIN }),
      ...times(10, { own: ONE_AIR, result: LOSS }),
      ...times(14, { own: ONE_AIR, result: WIN }),
      // Another deck's, and another mode's: neither counts.
      ...times(3, { own: swapped([KNIGHT, PRINCE]), opponents: [deck(BALLOON)], result: LOSS }),
      ...times(3, { own: ONE_AIR, opponents: [deck(BALLOON)], result: LOSS, mode: "war" }),
    ]);
    const { beats, deck: id } = await getLadderDeck();
    expect(beats).toMatchObject({
      status: "ok",
      overall: { lossPercent: 50, battles: 34, claim: "battles" },
      cards: [{ card: { name: "Balloon" }, lossPercent: 70, battles: 10, claim: "card:26000006" }],
    });
    expect(
      await countedAndListed([{ claim: "card:26000006", battles: 10 }], id, "ladder_pol"),
    ).toEqual([{ claim: "card:26000006", counted: 10, listed: 10 }]);
  });

  it("US1 AS6: leaves out a card met in 5 battles", async () => {
    await storeDoctorBattles([
      ...times(5, { own: ONE_AIR, opponents: [deck(BALLOON)], result: LOSS }),
      ...times(6, { own: ONE_AIR, opponents: [deck(GOLEM)], result: LOSS }),
      ...times(9, { own: ONE_AIR }),
    ]);
    const { beats } = await getLadderDeck();
    expect(beats.status === "ok" && namesOf(beats.cards.map((c) => c.card))).toEqual(["Golem"]);
  });

  it("US1 AS7: lists the 4 furthest above of 6, furthest first", async () => {
    const lost: [number, number][] = [
      [GOLEM, 4],
      [BALLOON, 9],
      [PRINCE, 7],
      [MINIONS, 8],
      [ARROWS, 5],
      [BARREL, 6],
    ];
    await storeDoctorBattles([
      ...lost.flatMap(([id, losses]) => [
        ...times(losses, { own: ONE_AIR, opponents: [deck(id)], result: LOSS }),
        ...times(10 - losses, { own: ONE_AIR, opponents: [deck(id)] }),
      ]),
      ...times(60, { own: ONE_AIR }),
    ]);
    const { beats } = await getLadderDeck();
    expect(beats.status === "ok" && namesOf(beats.cards.map((c) => c.card))).toEqual([
      "Balloon",
      "Minions",
      "Prince",
      "Barbarian Barrel",
    ]);
  });

  it("US1 AS8: gives a trend point for each of the last 10 UK days, or how many battles it has", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-20T12:00:00.000Z"), toFake: ["Date"] });
    mockAccessCerts();
    await storeDoctorBattles([
      ...Array.from({ length: 4 }, (_, i) => ({
        own: ONE_AIR,
        time: `2026-12-10T12:0${String(i)}:00.000Z`,
      })),
      { own: ONE_AIR, time: "2026-12-12T12:00:00.000Z", result: LOSS },
      { own: ONE_AIR, time: "2026-12-13T12:00:00.000Z" },
    ]);
    const { trend, deck: id } = await getLadderDeck();
    expect(trend.map((p) => [p.status, p.battles])).toEqual([
      ["too_few", 4],
      ["ok", 5],
      ...Array.from({ length: 7 }, () => ["ok", 6]),
      ["too_few", 2],
    ]);
    expect(trend[1]).toMatchObject({ day: "2026-12-12", winPercent: 80, claim: "days:2026-12-12" });
    expect(
      (await countedAndListed(claimsIn(trend), id, "ladder_pol")).map((c) => c.listed),
    ).toEqual([5, 6, 6, 6, 6, 6, 6, 6]);
    vi.useRealTimers();
  });

  it("every claim lists exactly the battles it counts (FR-007, SC-002)", async () => {
    await storeDoctorBattles([
      ...times(20, { own: ONE_AIR, opponents: [deck(BALLOON)], result: LOSS }),
      ...times(20, { own: ONE_AIR }),
      ...times(7, { own: ONE_AIR, mode: "war" }),
    ]);
    const ladder = await getLadderDeck();
    const claims = claimsIn(ladder);
    expect(claims.length).toBeGreaterThan(3);
    for (const { claim, counted, listed } of await countedAndListed(
      claims,
      ladder.deck,
      "ladder_pol",
    ))
      expect(listed, claim).toBe(counted);
  });
});

describe("GET /api/deck-doctor/ladder: elixir and chips", () => {
  const chips = async () => {
    const { chips: all } = await getLadderDeck();
    return all.map(({ chip, status, have, need, metBy }) => [chip, status, have, need, metBy]);
  };

  it("compares the average with top players' decks (FR-012)", async () => {
    await storeDoctorBattles(times(3, { own: ONE_AIR }));
    await env.DB.batch([
      env.DB.prepare("INSERT INTO top_deck_sample VALUES ('2026-01-01T07:15:00.000Z', 0, 141)"),
      env.DB.prepare(
        "INSERT INTO top_deck_win_condition VALUES ('2026-01-01T07:15:00.000Z', 0, ?, 12, 3.1)",
      ).bind(HOG),
    ]);
    expect((await getLadderDeck()).elixirComparison).toMatchObject({
      average: 3.25,
      battles: 3,
      sample: { sampledAt: "2026-01-01T07:15:00.000Z", outOfDate: true },
      topPlayers: [{ card: { name: "Hog Rider" }, decks: 12, average: 3.1 }],
    });
  });

  it("has the five chips in order, with what meets each (FR-018)", async () => {
    await storeDoctorBattles([{ own: ONE_AIR }]);
    expect(await chips()).toEqual([
      ["winCondition", "met", 1, 1, null],
      ["smallSpell", "met", 1, 1, null],
      ["bigSpell", "met", 1, 1, "bigSpell"],
      ["airDefence", "gap", 1, 2, null],
      ["building", "met", 1, 1, null],
    ]);
    const { chips: all } = await getLadderDeck();
    expect(all.map((c) => namesOf(c.cards))).toEqual([
      ["Hog Rider"],
      ["The Log"],
      ["Fireball"],
      ["Musketeer"],
      ["Cannon"],
    ]);
  });

  it("shows a missing building as a gap, and a second small spell as the big one", async () => {
    await storeDoctorBattles([{ own: swapped([27000000, BARREL], [28000000, PRINCE]) }]);
    expect((await chips()).slice(2)).toEqual([
      ["bigSpell", "met", 2, 1, "secondSmallSpell"],
      ["airDefence", "gap", 1, 2, null],
      ["building", "gap", 0, 1, null],
    ]);
  });

  it("can't check what is missing with a card that isn't on the role list", async () => {
    await storeDoctorBattles([{ own: swapped([LOG, 26999999]) }]);
    expect((await chips()).map((c) => c.slice(0, 2))).toEqual([
      ["winCondition", "met"],
      ["smallSpell", "unknown"],
      ["bigSpell", "met"],
      ["airDefence", "unknown"],
      ["building", "met"],
    ]);
    expect((await getLadderDeck()).unclassified).toEqual([{ id: 26999999, name: null }]);
  });
});

it("is refused without an Access token, and never cached", async () => {
  const refused = await getWithoutToken("/api/deck-doctor/ladder");
  expect(refused.status).toBe(403);
  expect(refused.headers.get("cache-control")).toBe("no-store");
});
