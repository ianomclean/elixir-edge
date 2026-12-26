import { act, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { panel, renderToday } from "@/test/render-today";
import { FRESH } from "@/test/today";

const WAR = "War decks today";
const RACE = "River race position";
/** 5 h 32 min after the test body's generatedAt (12:00 UTC). */
const warDay = { status: "war_day", endsAt: "2026-12-10T17:32:00.000Z", ...FRESH } as const;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the war decks panel", () => {
  it("US1 AS1: says 3 of 4 left, about when the day ends and how long that is", async () => {
    await renderToday({ war: { ...warDay, decksLeft: 3 } });
    expect(panel(WAR).getByText("3 of 4 war decks left")).toBeTruthy();
    expect(panel(WAR).getByText("The war day ends about 17:32, in about 5 h 32 min.")).toBeTruthy();
    expect(panel(WAR).getByText("Fetched 11:45")).toBeTruthy();
  });

  it("US1 AS2: says no decks are left and all are used", async () => {
    await renderToday({ war: { ...warDay, decksLeft: 0 } });
    expect(panel(WAR).getByText("No war decks left. All 4 are used.")).toBeTruthy();
  });

  it("US1 AS3: says No war today, with no count or end time", async () => {
    await renderToday({
      war: { status: "training", ...FRESH },
      race: { status: "ok", position: 1, joint: false, clans: 5, ...FRESH },
    });
    expect(panel(WAR).getByText("No war today")).toBeTruthy();
    expect(panel(WAR).text()).not.toMatch(/deck.* left|ends/);
    expect(panel(RACE).getByText("1st of 5")).toBeTruthy();
  });

  it("US1 AS4: shows the end in UK time, with the date when it is tomorrow", async () => {
    await renderToday({ war: { ...warDay, decksLeft: 3, endsAt: "2026-12-11T09:45:00.000Z" } });
    expect(
      panel(WAR).getByText("The war day ends about 11 Dec, 09:45, in about 21 h 45 min."),
    ).toBeTruthy();
  });

  it("US1 AS5: says it is waiting for the next update, with no deck count", async () => {
    await renderToday({ war: { status: "waiting", ...FRESH } });
    expect(panel(WAR).getByText(/waiting for the next update/i)).toBeTruthy();
    expect(panel(WAR).text()).not.toMatch(/deck.* left/);
  });

  it("counts down while the screen is open, then waits for the next update", async () => {
    // A device clock that is wrong makes no difference: only the time elapsed counts.
    vi.setSystemTime(new Date("2031-01-01T00:00:00.000Z"));
    await renderToday({ war: { ...warDay, decksLeft: 3, endsAt: "2026-12-10T12:02:00.000Z" } });
    expect(panel(WAR).getByText(/in about 2 min/)).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(75_000));
    expect(panel(WAR).getByText(/in less than a minute/)).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(45_000));
    expect(panel(WAR).getByText(/waiting for the next update/i)).toBeTruthy();
    expect(panel(WAR).text()).not.toMatch(/deck.* left/);
  });

  it("doesn't assume 4 decks when the player isn't in the race", async () => {
    await renderToday({ war: { status: "not_in_race", ...FRESH } });
    expect(panel(WAR).getByText("No war data for this player in the current race.")).toBeTruthy();
  });
});

describe("the race position panel", () => {
  it("US1 AS6: shows a shared position as joint", async () => {
    await renderToday({ race: { status: "ok", position: 2, joint: true, clans: 5, ...FRESH } });
    expect(panel(RACE).getByText("Joint 2nd of 5")).toBeTruthy();
  });

  it("says when the race has not started moving", async () => {
    await renderToday({ race: { status: "not_moving", clans: 5, ...FRESH } });
    expect(panel(RACE).getByText("The race hasn't started moving yet.")).toBeTruthy();
    expect(panel(RACE).text()).not.toMatch(/1st/);
  });

  it("US1 AS8: in no race, both panels say so and show no figures", async () => {
    await renderToday({
      war: { status: "no_race", ...FRESH },
      race: { status: "no_race", ...FRESH },
    });
    for (const title of [WAR, RACE]) {
      expect(panel(title).getByText("The clan is not in a river race.")).toBeTruthy();
      expect(panel(title).text().replace("Fetched 11:45", "")).not.toMatch(/\d/);
    }
  });
});
