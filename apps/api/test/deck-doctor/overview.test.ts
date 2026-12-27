import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OverviewSchema } from "../../src/deck-doctor/contract";
import { CERTS_URL, HEADER, mintToken, mockAccessCerts } from "../support/access";
import { clearTodayTables, deck } from "../support/f3";
import { getDoctor, storeDoctorBattles, type TestCard } from "../support/f4";

const URL_DOCTOR = "https://example.com/api/deck-doctor";
const overview = async () => OverviewSchema.parse(await getDoctor(""));

let fetchSpy: ReturnType<typeof mockAccessCerts>;
beforeEach(async () => {
  await clearTodayTables();
  fetchSpy = mockAccessCerts();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/deck-doctor", () => {
  it("refuses a request without a valid token (FR-027)", async () => {
    const res = await exports.default.fetch(URL_DOCTOR);
    expect(res.status).toBe(403);
  });

  it("answers from stored data only, and is never cached (FR-027)", async () => {
    const res = await exports.default.fetch(URL_DOCTOR, {
      headers: { [HEADER]: await mintToken() },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const urls = fetchSpy.mock.calls.map(([input]) =>
      input instanceof Request ? input.url : input.toString(),
    );
    expect(urls.filter((url) => url !== CERTS_URL)).toEqual([]);
  });

  it("shows no deck and no date before the first battle", async () => {
    expect(await overview()).toMatchObject({ range: null, decks: [] });
  });

  it("names every stored card not on the role list, in a deck or not (FR-015)", async () => {
    await env.DB.batch(
      [
        [26999999, "Newer Card"],
        [26000000, "Knight"],
        [26999998, "New Card"],
      ].map((card) => env.DB.prepare("INSERT INTO card (id, name) VALUES (?, ?)").bind(...card)),
    );
    expect((await overview()).unclassified).toEqual([
      { id: 26999998, name: "New Card" },
      { id: 26999999, name: "Newer Card" },
    ]);
  });

  it("US1 AS1: counts the same cards in another order or at other levels as one deck", async () => {
    const cards = deck(1, 2);
    await storeDoctorBattles([
      { own: cards },
      { own: cards.toReversed() },
      { own: cards.map((id): TestCard => ({ id, below: 3 })) },
    ]);
    const { decks, range } = await overview();
    expect(decks.map((d) => d.battles)).toEqual([3]);
    expect(range?.battles).toBe(3);
  });

  it("US1 AS2: counts another card in an Evolution or Hero slot as another deck", async () => {
    const [a = 0, b = 0, ...rest] = deck(1, 2);
    await storeDoctorBattles([
      { own: [{ id: a, slot: "evolution" }, b, ...rest] },
      { own: [a, { id: b, slot: "evolution" }, ...rest] },
      { own: [a, { id: b, slot: "hero" }, ...rest] },
    ]);
    const { decks } = await overview();
    expect(decks).toHaveLength(3);
    expect(decks[0]?.cards[1]).toEqual({ id: 2, name: null, slot: "hero" });
  });

  it("US1 AS5: leaves out a battle between two clanmates", async () => {
    await storeDoctorBattles([{}, { ownerTag: null }]);
    expect((await overview()).range?.battles).toBe(1);
  });

  it("US2 AS6: leaves out duels, 2v2, boat battles and odd deck sizes (FR-004)", async () => {
    await storeDoctorBattles([
      { type: "riverRaceDuel", own: [...deck(1), ...deck(2), ...deck(3)] },
      { type: "clanMate2v2", opponents: [deck(), deck()], teammate: true },
      { type: "boatBattle" },
      { opponents: [deck().slice(1)] },
      { own: deck().slice(1) },
      {},
    ]);
    expect((await overview()).range?.battles).toBe(1);
  });

  it("puts the most recently played deck first, with its average elixir (FR-002)", async () => {
    await env.DB.prepare(
      "INSERT INTO card (id, name, elixir_cost) VALUES (1, 'Knight', 3), (2, 'Archers', 4)",
    ).run();
    await storeDoctorBattles([
      { own: deck(1, 2), time: "2026-01-07T12:00:00.000Z" },
      { own: deck(3), time: "2026-02-08T12:00:00.000Z" },
      { own: deck(1, 2), time: "2025-12-06T12:00:00.000Z" },
    ]);
    const { decks, range } = await overview();
    expect(decks.map((d) => [d.cards[0]?.id, d.battles])).toEqual([
      [3, 1],
      [1, 2],
    ]);
    expect(decks[1]?.elixir.average).toBe(3.5);
    expect(range).toEqual({
      battles: 3,
      from: "2025-12-06T12:00:00.000Z",
      to: "2026-02-08T12:00:00.000Z",
    });
  });
});
