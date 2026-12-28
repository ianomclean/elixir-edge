import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeckViewSchema, OverviewSchema } from "../../src/deck-doctor/contract";
import { mockAccessCerts } from "../support/access";
import { clearTodayTables, deck } from "../support/f3";
import { getDoctor, getEvidence, storeDoctorBattles, times } from "../support/f4";

const [HOG, GOLEM, KNIGHT] = [26000021, 26000009, 26000000];

beforeEach(async () => {
  await clearTodayTables();
  mockAccessCerts();
  await env.DB.prepare("INSERT INTO card (id, name) VALUES (26000021, 'Hog Rider')").run();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const overview = async () => OverviewSchema.parse(await getDoctor(""));

/** Battles that give every kind of claim so far something to count, over two decks. */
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
    const { cardsYouLoseTo } = await overview();
    if (cardsYouLoseTo.status !== "ok") throw new Error("too few");
    const [hog] = cardsYouLoseTo.cards;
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

  it("lists as many battles as every claim of both views counts, across pages (SC-003)", async () => {
    await storeDoctorBattles(MIXED);
    const all = await overview();
    const claims: { claim: string; battles: number; deck?: string }[] = [];
    const collect = (value: unknown, of?: string) => {
      if (typeof value !== "object" || value === null) return;
      const { claim, battles } = value as { claim?: unknown; battles?: unknown };
      if (typeof claim === "string" && typeof battles === "number") {
        claims.push({ claim, battles, ...(of === undefined ? {} : { deck: of }) });
      }
      for (const inner of Object.values(value)) collect(inner, of);
    };
    collect(all);
    for (const { deck: id } of all.decks) {
      collect(DeckViewSchema.parse(await getDoctor(`/decks/${id}`)), id);
    }
    expect(claims.length).toBeGreaterThan(8);
    expect(claims.some((c) => c.battles > 25)).toBe(true);
    for (const { claim, battles, deck: id } of claims) {
      const evidence = await getEvidence(claim, id);
      expect(evidence.total, `${claim} ${id ?? ""}`).toBe(battles);
      expect(new Set(evidence.battles.map((b) => b.time)).size, claim).toBe(battles);
    }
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
    const before = [await overview(), await getEvidence("battles")];
    await env.DB.prepare("UPDATE battle_player SET tag = NULL WHERE role <> 'owner'").run();
    expect([await overview(), await getEvidence("battles")]).toEqual(before);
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
    const [newest] = (await overview()).decks;
    const evidence = await getEvidence("battles", newest?.deck);
    expect(evidence.total).toBe(6);
    expect(evidence.deck).toMatchObject(newest?.cards ?? []);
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
