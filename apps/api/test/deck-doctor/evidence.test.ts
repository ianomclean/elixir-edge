import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockAccessCerts } from "../support/access";
import { clearTodayTables, deck } from "../support/f3";
import { getDoctor, getEvidence, storeDoctorBattles, times } from "../support/f4";
import { claimsIn, countedAndListed, getLadderDeck, getWar } from "../support/f4b";

const [HOG, GOLEM, KNIGHT] = [26000021, 26000009, 26000000];

beforeEach(async () => {
  await clearTodayTables();
  mockAccessCerts();
  await env.DB.prepare("INSERT INTO card (id, name) VALUES (26000021, 'Hog Rider')").run();
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** Battles in every mode, over two decks. */
const MIXED = [
  ...times(30, { own: deck(1), opponents: [deck(HOG, KNIGHT)], result: "loss" }),
  ...times(7, { own: deck(1), opponents: [deck(GOLEM)], mode: "war" as const }),
  ...times(6, {
    own: deck(2),
    opponents: [deck(KNIGHT)],
    mode: "other" as const,
    result: "draw" as const,
  }),
];

describe("GET /api/deck-doctor/battles (FR-023)", () => {
  it("US3 AS1: lists exactly the 14 battles counted, newest first", async () => {
    await storeDoctorBattles([
      ...times(14, { opponents: [deck(HOG)], result: "loss" }),
      ...times(20, { opponents: [deck(KNIGHT)] }),
    ]);
    const { beats } = await getLadderDeck();
    if (beats.status !== "ok") throw new Error("too few");
    const [hog] = beats.cards;
    expect(hog).toMatchObject({ battles: 14, claim: "card:26000021" });

    const evidence = await getEvidence(hog?.claim ?? "");
    expect(evidence).toMatchObject({
      total: 14,
      pages: 1,
      card: { name: "Hog Rider" },
      deck: null,
    });
    expect(evidence.battles).toHaveLength(14);
    for (const { opponents } of evidence.battles) {
      expect(opponents[0]?.map((c) => c.id)).toContain(HOG);
    }
    const listed = evidence.battles.map((b) => b.time);
    expect(listed).toEqual(listed.toSorted().toReversed());
    expect(new Set(listed).size).toBe(14);
  });

  it("lists as many battles as every claim of both tabs counts, across pages (SC-003)", async () => {
    const at = (time: string, battle: object) => ({ ...battle, time });
    const now = Date.now();
    const recent = (i: number) => new Date(now - i * 60_000).toISOString();
    await storeDoctorBattles([
      ...times(30, { own: deck(1), opponents: [deck(HOG, KNIGHT)], result: "loss" }).map((b, i) =>
        at(recent(i), b),
      ),
      ...times(7, { own: deck(1), opponents: [deck(GOLEM)], mode: "war" }).map((b, i) =>
        at(recent(i + 30), b),
      ),
    ]);
    const ladder = await getLadderDeck();
    const { decks } = await getWar();
    expect(decks).toHaveLength(1);
    const found = [
      ...(await countedAndListed(claimsIn(ladder), ladder.deck, "ladder_pol")),
      ...(await countedAndListed(claimsIn(decks), decks[0]?.deck ?? "", "war")),
    ];
    expect(found.length).toBeGreaterThan(4);
    expect(found.some((c) => c.counted > 25)).toBe(true);
    for (const { claim, counted, listed } of found) expect(listed, claim).toBe(counted);
  });

  it("US3 AS2: gives time, mode, result, crowns and both decks, but no name or tag", async () => {
    await storeDoctorBattles([
      {
        time: "2026-07-01T19:30:00.000Z",
        mode: "war",
        result: "loss",
        own: [{ id: HOG, slot: "evolution", below: 2, maxLevel: 14 }, ...deck().slice(1)],
        opponents: [deck(GOLEM)],
      },
    ]);
    const body = await getDoctor("/battles?claim=battles");
    expect(body).toMatchObject({
      battles: [
        {
          time: "2026-07-01T19:30:00.000Z",
          mode: "war",
          result: "loss",
          ownCrowns: 0,
          opponentCrowns: 1,
        },
      ],
    });
    const [battle] = (await getEvidence("battles")).battles;
    expect(battle?.own[0]).toEqual({
      id: HOG,
      name: "Hog Rider",
      elixirCost: null,
      picture: null,
      slot: "evolution",
      // 2 below its own maximum of 14, on the game's scale of 16 (F4b FR-011).
      level: 14,
    });
    expect(battle?.opponents[0]?.[0]).toMatchObject({ id: GOLEM, name: null, level: 16 });
    expect(JSON.stringify(body)).not.toMatch(/PQL|tag/i);
  });

  it("US3 AS3: is the same after the opponents' tags are deleted", async () => {
    await storeDoctorBattles(MIXED);
    const before = [await getEvidence("battles"), await getEvidence("card:26000021")];
    await env.DB.prepare("UPDATE battle_player SET tag = NULL WHERE role <> 'owner'").run();
    expect([await getEvidence("battles"), await getEvidence("card:26000021")]).toEqual(before);
  });

  it("pages by 25, and says when there are no more", async () => {
    await storeDoctorBattles(times(26, {}));
    const page = async (n: number) =>
      (await getDoctor(`/battles?claim=battles&page=${String(n)}`)) as { battles: unknown[] };
    expect(await page(1)).toMatchObject({ total: 26, page: 1, pages: 2 });
    expect((await page(1)).battles).toHaveLength(25);
    expect((await page(2)).battles).toHaveLength(1);
    expect((await page(3)).battles).toEqual([]);
  });

  it("keeps to one deck, named in the answer", async () => {
    await storeDoctorBattles(MIXED);
    const { deck: id, cards } = await getLadderDeck();
    const evidence = await getEvidence("battles", id);
    expect(evidence.total).toBe(37);
    const ids = (of: { id: number }[] | null) => of?.map((c) => c.id).toSorted();
    expect(ids(evidence.deck)).toEqual(ids(cards));
  });

  it("keeps to one mode, named in the answer (F4b FR-006)", async () => {
    await storeDoctorBattles(MIXED);
    expect(await getEvidence("battles", undefined, "war")).toMatchObject({ total: 7, mode: "war" });
    expect(await getEvidence("battles")).toMatchObject({ total: 43, mode: null });
  });

  it("shows each card's cost and its slot's own picture (F4b FR-004)", async () => {
    const at = (name: string) => `https://api-assets.clashroyale.com/${name}.png`;
    await env.DB.prepare(
      "UPDATE card SET elixir_cost = 4, picture = ?, picture_evolution = ? WHERE id = 26000021",
    )
      .bind(at("hog"), at("hog-evolution"))
      .run();
    await storeDoctorBattles([
      { own: [{ id: HOG, slot: "evolution" }, ...deck().slice(1)], opponents: [deck(HOG)] },
    ]);
    const { battles, card } = await getEvidence("card:26000021");
    expect(card).toMatchObject({ elixirCost: 4, picture: at("hog") });
    expect(battles[0]?.own[0]).toMatchObject({ elixirCost: 4, picture: at("hog-evolution") });
    expect(battles[0]?.opponents[0]?.[0]).toMatchObject({ picture: at("hog") });
  });

  it.each([
    "",
    "?claim=",
    "?claim=x",
    "?claim=battles&deck=x",
    "?claim=battles&mode=x",
    "?claim=battles&mode=",
    "?claim=battles&page=0",
    "?claim=battles&page=1.5",
    "?claim=battles&page=-1",
    "?claim=card:%23PQL00088",
  ])("refuses %j", async (query) => {
    expect(await getDoctor(`/battles${query}`, 400)).toEqual({ error: "bad_request" });
  });
});
