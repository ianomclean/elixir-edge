import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CERTS_URL, HEADER, mintToken, mockAccessCerts } from "../support/access";
import { clearTodayTables, deck } from "../support/f3";
import { getDoctor, getEvidence, storeDoctorBattles, type TestCard } from "../support/f4";
import { getLadder } from "../support/f4b";

let fetchSpy: ReturnType<typeof mockAccessCerts>;
beforeEach(async () => {
  await clearTodayTables();
  fetchSpy = mockAccessCerts();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const ROUTES = ["/ladder", "/war", "/battles?claim=battles"];

describe("the deck doctor's routes", () => {
  it.each(ROUTES)("%s refuses a request without a valid token (F4 FR-027)", async (path) => {
    const res = await exports.default.fetch(`https://example.com/api/deck-doctor${path}`);
    expect(res.status).toBe(403);
  });

  it.each(ROUTES)("%s answers from stored data only, and is never cached", async (path) => {
    const res = await exports.default.fetch(`https://example.com/api/deck-doctor${path}`, {
      headers: { [HEADER]: await mintToken() },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const urls = fetchSpy.mock.calls.map(([input]) =>
      input instanceof Request ? input.url : input.toString(),
    );
    expect(urls.filter((url) => url !== CERTS_URL)).toEqual([]);
  });

  it("no longer has F4's views (FR-012)", async () => {
    await storeDoctorBattles([{}]);
    await expect(getDoctor("", 404)).resolves.toBeDefined();
    await expect(getDoctor(`/decks/${deck().toSorted().join("-")}`, 404)).resolves.toBeDefined();
  });
});

describe("the battles that count (F4 FR-004)", () => {
  const total = async () => (await getEvidence("battles")).total;

  it("leave out duels, 2v2, boat battles, odd deck sizes and clanmates' battles", async () => {
    await storeDoctorBattles([
      { type: "riverRaceDuel", own: [...deck(1), ...deck(2), ...deck(3)] },
      { type: "clanMate2v2", opponents: [deck(), deck()], teammate: true },
      { type: "boatBattle" },
      { opponents: [deck().slice(1)] },
      { own: deck().slice(1) },
      { ownerTag: null },
      {},
    ]);
    expect(await total()).toBe(1);
  });

  it("are one deck's whatever the cards' order or levels, but not with another slot", async () => {
    const cards = deck(1, 2);
    const [first = 0, ...rest] = cards;
    await storeDoctorBattles([
      { own: [{ id: first, slot: "evolution" }, ...rest] },
      { own: cards },
      { own: cards.toReversed() },
      { own: cards.map((id): TestCard => ({ id, below: 3 })) },
    ]);
    const { deck: ladder } = await getLadder();
    expect(ladder?.range?.battles).toBe(3);
    expect(await total()).toBe(4);
  });
});
