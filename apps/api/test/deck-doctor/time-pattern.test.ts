import { describe, expect, it } from "vitest";
import type { PlayedBattle } from "../../src/deck-doctor/records";
import { findTimePattern, timeBattles, ukHour } from "../../src/deck-doctor/time-pattern";

const START = Date.parse("2026-01-05T12:00:00.000Z");
const MINUTE = 60_000;
type Result = PlayedBattle["result"];
const L: Result = "loss";
const W: Result = "win";
const D: Result = "draw";

let row = 0;
const at = (ms: number, result: Result = W): PlayedBattle => ({
  row: (row += 1),
  time: new Date(ms).toISOString(),
  result,
});

/** Battles with the given minutes since the one before, newest first. */
function played(...battles: [gapMinutes: number, result: Result][]): PlayedBattle[] {
  let time = START;
  return battles.map(([gap, result]) => at((time += gap * MINUTE), result)).reverse();
}
/** `n` battles, each a session of its own. */
const alone = (n: number, result: Result = W, from = START - 100 * 3_600_000) =>
  Array.from({ length: n }, (_, i) => at(from - i * 3_600_000, result));

/** Oldest first, for reading. */
const timed = (battles: PlayedBattle[]) => timeBattles(battles).toReversed();

describe("ukHour (FR-012)", () => {
  it("adds an hour in summer only", () => {
    expect(ukHour("2026-01-05T20:30:00.000Z")).toBe(20);
    expect(ukHour("2026-07-05T20:30:00.000Z")).toBe(21);
    expect(ukHour("2026-07-05T23:30:00.000Z")).toBe(0);
  });

  it("changes at 01:00 UTC on the last Sundays of March and October", () => {
    expect(ukHour("2026-03-29T00:59:59.999Z")).toBe(0);
    expect(ukHour("2026-03-29T01:00:00.000Z")).toBe(2);
    // The repeated hour counts as one hour of the day.
    expect(ukHour("2026-10-25T00:30:00.000Z")).toBe(1);
    expect(ukHour("2026-10-25T01:00:00.000Z")).toBe(1);
  });

  it("agrees with the time zone database around every change for ten years", () => {
    const clock = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London",
      hour: "2-digit",
      hourCycle: "h23",
    });
    const wrong: string[] = [];
    for (let year = 2020; year < 2031; year++) {
      for (const month of [2, 9]) {
        for (let hour = 20 * 24; hour < 33 * 24; hour++) {
          const time = new Date(Date.UTC(year, month, 1, hour)).toISOString();
          if (Number(clock.format(new Date(time))) !== ukHour(time)) wrong.push(time);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe("sessions (FR-012)", () => {
  it("end when 30 minutes pass between two battles, and not a moment sooner", () => {
    const lengths = (gap: number) =>
      timed(played([0, W], [5, W], [5, W], [gap, W])).map((t) => t.session);
    expect(lengths(29.99)).toEqual(["medium", "medium", "medium", "medium"]);
    expect(lengths(30)).toEqual(["short", "short", "short", "short"]);
  });

  it.each([
    [3, "short"],
    [4, "medium"],
    [6, "medium"],
    [7, "long"],
  ])("%i battles are a %s session", (n, length) => {
    const battles = played(...Array.from({ length: n }, (): [number, Result] => [5, W]));
    expect(new Set(timed(battles).map((t) => t.session))).toEqual(new Set([length]));
  });
});

describe("the losing run (FR-012)", () => {
  const tilt = (...battles: [number, Result][]) => timed(played(...battles)).map((t) => t.tilt);

  it("US5 AS6: counts the battle 10 minutes after 3 losses, not one 31 minutes after", () => {
    expect(tilt([0, L], [5, L], [5, L], [10, W])).toEqual([false, false, false, true]);
    expect(tilt([0, L], [5, L], [5, L], [31, W])).toEqual([false, false, false, false]);
  });

  it("goes on while the losses do, and ends with a win or a draw", () => {
    expect(tilt([0, L], [5, L], [5, L], [5, L], [5, W], [5, L])).toEqual([
      false,
      false,
      false,
      true,
      true,
      false,
    ]);
    expect(tilt([0, L], [5, L], [5, D], [5, L], [5, L])).not.toContain(true);
  });
});

describe("findTimePattern", () => {
  it("US5 AS4: needs 20 battles", () => {
    expect(findTimePattern(alone(19))).toEqual({ status: "too_few", battles: 19, needed: 20 });
    expect(findTimePattern(alone(20))).toMatchObject({ status: "ok", battles: 20 });
  });

  it("US5 AS5: shows an hour with 6 battles, not one with 2", () => {
    const hour = (h: number, n: number, losses = 0) =>
      Array.from({ length: n }, (_, i) => at(Date.UTC(2026, 0, 5 + i, h, 10), i < losses ? L : W));
    const battles = [...hour(20, 6, 2), ...hour(8, 2), ...hour(13, 12)].sort((a, b) =>
      a.time < b.time ? 1 : -1,
    );
    const pattern = findTimePattern(battles);
    if (pattern.status !== "ok") throw new Error("too few");
    expect(pattern.hours).toEqual([
      { hour: 8, status: "too_few", battles: 2, needed: 5 },
      { hour: 13, status: "ok", rate: { battles: 12, wins: 12 } },
      { hour: 20, status: "ok", rate: { battles: 6, wins: 4 } },
    ]);
  });

  it("rates each session length and the losing run against all battles", () => {
    const run: [number, Result][] = [
      [0, L],
      [5, L],
      [5, L],
      [5, L],
      [5, L],
      [5, L],
      [5, W],
      [5, D],
    ];
    // Four come straight after 3 or more losses: the fourth to sixth loss, and the win.
    const pattern = findTimePattern([...played(...run), ...alone(12)]);
    if (pattern.status !== "ok") throw new Error("too few");
    expect(pattern.sessions).toEqual([
      { session: "short", status: "ok", rate: { battles: 12, wins: 12 } },
      { session: "medium", status: "too_few", battles: 0, needed: 5 },
      { session: "long", status: "ok", rate: { battles: 8, wins: 1 } },
    ]);
    expect(pattern.overall).toEqual({ battles: 20, losses: 6 });
    expect(pattern.tilt).toEqual({ status: "too_few", battles: 4, needed: 5 });

    const sixth = played([0, L], [5, L], [5, L], [5, L], [5, L], [5, L], [5, L], [5, W]);
    expect(findTimePattern([...sixth, ...alone(12)])).toMatchObject({
      tilt: { status: "ok", rate: { battles: 5, losses: 4 } },
    });
  });
});
