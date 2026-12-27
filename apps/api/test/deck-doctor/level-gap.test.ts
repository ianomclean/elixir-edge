import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OverviewSchema } from "../../src/deck-doctor/contract";
import { mockAccessCerts } from "../support/access";
import { clearTodayTables, deck } from "../support/f3";
import { getDoctor, getEvidence, storeDoctorBattles, times, type TestCard } from "../support/f4";

beforeEach(async () => {
  await clearTodayTables();
  mockAccessCerts();
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** A deck of the given maximum level, `below` levels below it in total. */
const levelled = (below: number, maxLevel = 16): TestCard[] =>
  deck().map((id, i) => ({ id, maxLevel, below: i === 0 ? below : 0 }));
const levels = async () => OverviewSchema.parse(await getDoctor("")).levels;

describe("the level gap, over stored battles", () => {
  it("US5 AS1: shows none with 9 battles, and one with a 10th", async () => {
    await storeDoctorBattles(times(9, {}));
    expect(await levels()).toEqual({ status: "too_few", battles: 9, needed: 10 });
    await storeDoctorBattles([{}]);
    expect(await levels()).toMatchObject({ status: "ok", battles: 10 });
  });

  it("US5 AS2, AS3: groups battles by the average difference, and lists each group's", async () => {
    await storeDoctorBattles([
      ...times(4, { own: levelled(4), result: "loss" }), // 0.5 lower
      ...times(2, { own: levelled(4) }),
      { own: levelled(3) }, // 0.375 lower
      { opponents: [levelled(3)] }, // 0.375 higher
      ...times(3, { opponents: [levelled(4)] }), // 0.5 higher
      { opponents: [levelled(4)], result: "loss" },
    ]);
    const shown = await levels();
    expect(shown).toMatchObject({
      status: "ok",
      battles: 12,
      groups: [
        { group: "under", wins: 2, losses: 4, battles: 6 },
        { group: "even", battles: 2 },
        { group: "over", wins: 3, losses: 1, battles: 4 },
      ],
    });
    if (shown.status !== "ok") throw new Error("too few");
    for (const { claim, battles } of shown.groups) {
      expect((await getEvidence(claim)).battles, claim).toHaveLength(battles);
    }
  });

  it("puts cards of different rarities on one scale: levels below their own maximum", async () => {
    await storeDoctorBattles(times(10, { own: levelled(0, 8), opponents: [levelled(0, 16)] }));
    expect(await levels()).toMatchObject({ averageGap: 0, groups: [{}, { battles: 10 }, {}] });
  });
});
