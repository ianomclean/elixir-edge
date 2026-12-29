import { act, cleanup, fireEvent, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { panel, renderToday } from "@/test/render-today";
import { FRESH } from "@/test/today";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const TITLE = "Clan war";
/** 5 h 32 min after the test body's generatedAt (12:00 UTC). */
const warDay = {
  status: "war_day",
  decksLeft: 3,
  endsAt: "2026-12-10T17:32:00.000Z",
  ...FRESH,
} as const;
const bars = [
  { name: "Test Clan 01", fame: 5000, own: false },
  { name: "Test Clan 00", fame: 4000, own: true },
  { name: "Test Clan 02", fame: 2500, own: false },
  { name: "Test Clan 03", fame: 1000, own: false },
  { name: "Test Clan 04", fame: 0, own: false },
];
const race = { status: "ok", position: 2, joint: false, clans: 5, bars, ...FRESH } as const;
const tiles = () =>
  within(panel(TITLE).getByRole("list", { name: "War decks today" })).getAllByRole("listitem");

describe("the clan war panel (FR-027)", () => {
  it("US4 AS1: shows tile 1 played, 2 to 4 to play, and about how long is left", async () => {
    await renderToday({ war: warDay, race });
    expect(tiles().map((t) => t.textContent)).toEqual([
      "1Played",
      "2To play",
      "3To play",
      "4To play",
    ]);
    expect(tiles()[0]?.className).toContain("text-muted-foreground");
    expect(tiles()[1]?.className).toContain("bg-gold");
    expect(panel(TITLE).getByText("Ends in about 5h 32m")).toBeTruthy();
    expect(
      panel(TITLE).getByText("3 war decks left today. Clan is 2nd of 5 in the river race"),
    ).toBeTruthy();
  });

  it.each([
    [0, "No war decks left today."],
    [1, "1 war deck left today."],
  ])("says how many are left, %i", async (decksLeft, words) => {
    await renderToday({ war: { ...warDay, decksLeft } });
    expect(panel(TITLE).getByText(words)).toBeTruthy();
    expect(tiles().filter((t) => t.textContent.includes("Played"))).toHaveLength(4 - decksLeft);
  });

  it("keeps the time it ends behind a tap, with the date when it is tomorrow", async () => {
    await renderToday({ war: { ...warDay, endsAt: "2026-12-11T09:45:00.000Z" } });
    expect(panel(TITLE).getByText("Ends in about 21h 45m")).toBeTruthy();
    fireEvent.click(panel(TITLE).getByRole("button", { name: "When does it end?" }));
    expect(panel(TITLE).getByText("The war day ends about 11 Dec, 09:45")).toBeTruthy();
  });

  it("US4 AS2: says No war today on a training day, with the position and bars", async () => {
    await renderToday({ war: { status: "training", ...FRESH }, race });
    expect(panel(TITLE).getByText("No war today")).toBeTruthy();
    expect(panel(TITLE).text()).not.toMatch(/left|Ends|To play/);
    expect(panel(TITLE).getByText("Clan is 2nd of 5 in the river race")).toBeTruthy();
    expect(panel(TITLE).getByRole("list", { name: "Fame" })).toBeTruthy();
  });

  it("US4 AS3: shows five fame bars on one scale, ours named Your clan and in gold", async () => {
    await renderToday({ race });
    const rows = within(panel(TITLE).getByRole("list", { name: "Fame" })).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Test Clan 015,000",
      "Your clan4,000",
      "Test Clan 022,500",
      "Test Clan 031,000",
      "Test Clan 040",
    ]);
    const shown = panel(TITLE).getAllByTestId("fame");
    expect(shown.map((b) => b.style.width)).toEqual(["100%", "80%", "50%", "20%", "0%"]);
    expect(shown.map((b) => b.className.includes("bg-gold"))).toEqual([
      false,
      true,
      false,
      false,
      false,
    ]);
  });

  it("says a shared position is joint", async () => {
    await renderToday({ race: { ...race, joint: true } });
    expect(panel(TITLE).getByText("Clan is joint 2nd of 5 in the river race")).toBeTruthy();
  });

  it("says when the race has not started moving, with no position", async () => {
    const still = bars.map((b) => ({ ...b, fame: 0 }));
    await renderToday({ race: { status: "not_moving", clans: 5, bars: still, ...FRESH } });
    expect(panel(TITLE).getByText("The race hasn't started moving yet")).toBeTruthy();
    expect(panel(TITLE).getAllByTestId("fame")[0]?.style.width).toBe("0%");
  });

  it("counts down while the screen is open, then waits for the next update", async () => {
    // A device clock that is wrong makes no difference: only the time elapsed counts.
    vi.setSystemTime(new Date("2031-01-01T00:00:00.000Z"));
    await renderToday({ war: { ...warDay, endsAt: "2026-12-10T12:02:00.000Z" } });
    expect(panel(TITLE).getByText("Ends in about 2m")).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(75_000));
    expect(panel(TITLE).getByText("Ends in less than a minute")).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(45_000));
    expect(panel(TITLE).getByText(/Waiting for the next update/)).toBeTruthy();
    expect(panel(TITLE).text()).not.toMatch(/left|To play/);
  });

  it.each([
    ["waiting", "The war day has ended. Waiting for the next update."],
    ["not_in_race", "No war data for this player in the current race."],
  ] as const)("shows no tiles when %s, and the race still", async (status, words) => {
    await renderToday({ war: { status, ...FRESH }, race });
    expect(panel(TITLE).getByText(words)).toBeTruthy();
    expect(panel(TITLE).queryByRole("list", { name: "War decks today" })).toBeNull();
    expect(panel(TITLE).getByRole("list", { name: "Fame" })).toBeTruthy();
  });

  it("says once that the clan is in no race, or that nothing is stored", async () => {
    await renderToday({
      war: { status: "no_race", ...FRESH },
      race: { status: "no_race", ...FRESH },
    });
    expect(panel(TITLE).getAllByText("The clan is not in a river race.")).toHaveLength(1);
    cleanup();
    await renderToday({});
    expect(panel(TITLE).getAllByText("No race data yet.")).toHaveLength(1);
  });

  it("shows either half when the other can't load (F3 FR-011)", async () => {
    await renderToday({ war: { status: "error" }, race });
    expect(panel(TITLE).getByText("Can't load this right now.")).toBeTruthy();
    expect(panel(TITLE).getByRole("list", { name: "Fame" })).toBeTruthy();
    cleanup();
    await renderToday({ war: warDay, race: { status: "error" } });
    expect(tiles()).toHaveLength(4);
    expect(panel(TITLE).getByText("Can't load this right now.")).toBeTruthy();
  });
});
