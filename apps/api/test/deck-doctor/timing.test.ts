import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OverviewSchema } from "../../src/deck-doctor/contract";
import { mockAccessCerts } from "../support/access";
import { clearTodayTables, deck } from "../support/f3";
import { getDoctor, getEvidence, storeDoctorBattles, type DoctorBattle } from "../support/f4";

beforeEach(async () => {
  await clearTodayTables();
  mockAccessCerts();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const overview = async () => OverviewSchema.parse(await getDoctor(""));
/** A battle on a day of July, when the UK is an hour ahead of UTC. */
const july = (day: number, utc: string, battle: DoctorBattle = {}): DoctorBattle => ({
  time: `2026-07-${String(day).padStart(2, "0")}T${utc}:00.000Z`,
  ...battle,
});
const days = (n: number, utc: string, battle: DoctorBattle = {}) =>
  Array.from({ length: n }, (_, i) => july(i + 1, utc, battle));

describe("the time pattern, over stored battles", () => {
  it("US5 AS4: shows none with 19 battles, and one with a 20th", async () => {
    await storeDoctorBattles(days(19, "12:00"));
    expect((await overview()).time).toEqual({ status: "too_few", battles: 19, needed: 20 });
    await storeDoctorBattles([july(20, "12:00")]);
    expect((await overview()).time).toMatchObject({ status: "ok", battles: 20, claim: "time" });
  });

  it("US5 AS5: uses UK hours, with a rate for 6 battles and none for 2 (FR-027)", async () => {
    await storeDoctorBattles([
      ...days(6, "19:30"), // 20:30 in the UK
      ...days(2, "07:30"),
      ...days(12, "12:30"),
    ]);
    const { time } = await overview();
    expect(time).toMatchObject({
      hours: [
        { hour: 8, status: "too_few", battles: 2, needed: 5 },
        { hour: 13, battles: 12 },
        { hour: 20, winPercent: 100, battles: 6, claim: "hour:20" },
      ],
    });
  });

  it("US5 AS6: compares battles after 3 losses with the rest, and every figure lists its battles", async () => {
    // Six losses, 5 minutes apart, on two days: three on each come after a run of three.
    const run = (day: number) =>
      Array.from({ length: 6 }, (_, i) =>
        july(day, `19:${String(i * 5).padStart(2, "0")}`, { result: "loss" }),
      );
    await storeDoctorBattles([...run(1), ...run(2), ...days(8, "08:00")]);
    const { time } = await overview();
    if (time.status !== "ok" || time.tilt.status !== "ok") throw new Error("too few");
    expect(time.tilt).toEqual({ status: "ok", lossPercent: 100, battles: 6, claim: "tilt" });
    expect(time.overall).toEqual({ lossPercent: 60, battles: 20, claim: "time" });
    for (const figure of [time.tilt, time.overall, ...time.hours, ...time.sessions]) {
      if (!("claim" in figure)) continue;
      const evidence = await getEvidence(figure.claim);
      expect(evidence.battles, figure.claim).toHaveLength(figure.battles);
    }
  });

  it("counts duels, 2v2 and boat battles, unlike every other panel (FR-004)", async () => {
    await storeDoctorBattles([
      ...days(18, "12:00"),
      july(19, "12:00", { type: "riverRaceDuel", own: [...deck(), ...deck(), ...deck()] }),
      july(20, "12:00", { type: "2v2", teammate: true, opponents: [deck(), deck()] }),
    ]);
    const { range, time } = await overview();
    expect(range?.battles).toBe(18);
    expect(time).toMatchObject({ status: "ok", battles: 20 });
    const [twoVersusTwo, duel] = (await getEvidence("time")).battles;
    expect(twoVersusTwo?.opponents).toHaveLength(2);
    expect(duel?.own).toHaveLength(24);
  });
});
