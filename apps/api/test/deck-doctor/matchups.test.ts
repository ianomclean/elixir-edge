import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OverviewSchema } from "../../src/deck-doctor/contract";
import { mockAccessCerts } from "../support/access";
import { clearTodayTables, deck } from "../support/f3";
import { getDoctor, storeDoctorBattles, times } from "../support/f4";

const [MEGA_KNIGHT, HOG, GOLEM] = [26000055, 26000021, 26000009];

beforeEach(async () => {
  await clearTodayTables();
  mockAccessCerts();
  await env.DB.prepare(
    "INSERT INTO card (id, name) VALUES (26000055, 'Mega Knight'), (26000021, 'Hog Rider')",
  ).run();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const overview = async () => OverviewSchema.parse(await getDoctor(""));
const against = (n: number, result: "win" | "loss", ...cards: number[]) =>
  times(n, { result, opponents: [deck(...cards)] });

describe("what beats the owner, over stored battles", () => {
  it("US2 AS1: 71% lost against Mega Knight (n=14) vs 48% overall (n=50)", async () => {
    await storeDoctorBattles([
      ...against(10, "loss", MEGA_KNIGHT),
      ...against(4, "win", MEGA_KNIGHT),
      ...against(14, "loss"),
      ...against(22, "win"),
    ]);
    const { cardsYouLoseTo } = await overview();
    expect(cardsYouLoseTo).toMatchObject({
      status: "ok",
      overall: { lossPercent: 48, battles: 50 },
      cards: [{ card: { name: "Mega Knight" }, lossPercent: 71, battles: 14 }],
    });
  });

  it("US2 AS2, AS4: sends no rate for 5 battles with a card or 3 against an archetype", async () => {
    await storeDoctorBattles([
      ...against(4, "loss", HOG),
      ...against(3, "loss", GOLEM),
      ...against(5, "loss", MEGA_KNIGHT),
      ...against(1, "win"),
    ]);
    const { cardsYouLoseTo, archetypes } = await overview();
    expect(JSON.stringify(cardsYouLoseTo)).not.toContain("Mega Knight");
    expect(archetypes).toEqual([
      expect.objectContaining({ status: "ok", winPercent: 0, battles: 4 }),
      expect.objectContaining({ archetype: null, status: "ok", winPercent: 17, battles: 6 }),
      { archetype: { id: GOLEM, name: null }, status: "too_few", battles: 3, needed: 4 },
    ]);
  });

  it("US2 AS6: duels, 2v2 and boat battles change nothing", async () => {
    await storeDoctorBattles(against(4, "win", HOG));
    const before = await overview();
    const opponents = [deck(HOG)];
    await storeDoctorBattles([
      { type: "riverRaceDuel", result: "loss", opponents },
      { type: "boatBattle", result: "loss", opponents },
      { type: "2v2", result: "loss", teammate: true, opponents: [deck(HOG), deck(HOG)] },
    ]);
    // Only the time pattern counts every battle (FR-004).
    const time = { status: "too_few", battles: 7, needed: 20 };
    expect(await overview()).toEqual({ ...before, time });
  });
});
