import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeckViewSchema, OverviewSchema } from "../../src/deck-doctor/contract";
import { mockAccessCerts } from "../support/access";
import { clearTodayTables, deck } from "../support/f3";
import { getDoctor, storeDoctorBattles, times } from "../support/f4";

beforeEach(async () => {
  await clearTodayTables();
  mockAccessCerts();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const newestDeck = async () => OverviewSchema.parse(await getDoctor("")).decks[0]?.deck ?? "";
const view = async () => DeckViewSchema.parse(await getDoctor(`/decks/${await newestDeck()}`));

describe("GET /api/deck-doctor/decks/:deck", () => {
  it("US1 AS3, AS4: a win rate for a mode with 5 battles, none with 4 (FR-006)", async () => {
    await storeDoctorBattles([
      ...times(3, { result: "win" }),
      { result: "loss" },
      { result: "draw" },
      ...times(4, { mode: "war", result: "win" }),
    ]);
    const { modes } = await view();
    expect(modes).toEqual([
      { mode: "ladder_pol", status: "ok", winPercent: 60, battles: 5, claim: "mode:ladder_pol" },
      { mode: "war", status: "too_few", battles: 4, needed: 5 },
      { mode: "other", status: "too_few", battles: 0, needed: 5 },
    ]);
  });

  it("US1 AS5: is not changed by a clanmates' battle with the same cards", async () => {
    await storeDoctorBattles([...times(5, {}), { ownerTag: null, result: "loss" }]);
    expect((await view()).modes[0]).toMatchObject({ winPercent: 100, battles: 5 });
  });

  it("keeps each deck's battles apart (FR-003)", async () => {
    await storeDoctorBattles([...times(5, { own: deck(1), result: "loss" }), { own: deck(2) }]);
    expect((await view()).range.battles).toBe(1);
  });

  it("answers 404 for a deck never played, or no deck at all", async () => {
    await storeDoctorBattles([{}]);
    expect(await getDoctor("/decks/1-2-3-4-5-6-7-8", 404)).toEqual({ error: "not_found" });
    expect(await getDoctor("/decks/%23PQL", 404)).toEqual({ error: "not_found" });
  });
});
