import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { panel, renderToday } from "@/test/render-today";
import { FRESH } from "@/test/today";

const DAY = "Since midnight";
const LAST = "Last 5 battles";
const record = { status: "ok", wins: 3, losses: 2, draws: 0, battles: 5, ...FRESH } as const;
const trophies = { status: "ok", trophies: 6560, change: 60, ...FRESH } as const;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("trophies and record since midnight", () => {
  it("US2 AS1: shows 3 wins, 2 losses and 5 battles, and no draws when there are none", async () => {
    await renderToday({ record });
    expect(panel(DAY).getByText("3 wins, 2 losses")).toBeTruthy();
    expect(panel(DAY).getByText("5 battles since midnight")).toBeTruthy();
    expect(panel(DAY).text()).not.toMatch(/draw/);
  });

  it("shows draws when there are any, with singular words for 1 (FR-008)", async () => {
    await renderToday({ record: { ...record, wins: 1, losses: 1, draws: 1, battles: 3 } });
    expect(panel(DAY).getByText("1 win, 1 loss, 1 draw")).toBeTruthy();
  });

  it("US2 AS3: shows 6,560 trophies, up 60 since midnight", async () => {
    await renderToday({ trophies });
    expect(panel(DAY).getByText("6,560 trophies")).toBeTruthy();
    expect(panel(DAY).getByText("Up 60 since midnight")).toBeTruthy();
  });

  it.each([
    [-45, "Down 45 since midnight"],
    [0, "No change since midnight"],
  ])("says a change of %i in words", async (change, text) => {
    await renderToday({ trophies: { ...trophies, change } });
    expect(panel(DAY).getByText(text)).toBeTruthy();
  });

  it("US2 AS4: says the change is not available, still showing the trophies", async () => {
    await renderToday({ trophies: { ...trophies, change: null } });
    expect(panel(DAY).getByText("6,560 trophies")).toBeTruthy();
    expect(panel(DAY).getByText("Change since midnight not available")).toBeTruthy();
  });

  it("US2 AS7: says No battles yet today, with no figures", async () => {
    await renderToday({ record: { ...record, wins: 0, losses: 0, battles: 0 } });
    expect(panel(DAY).getByText("No battles yet today")).toBeTruthy();
    expect(panel(DAY).text()).not.toMatch(/0 wins/);
  });
});

describe("the last 5 battles", () => {
  it("US2 AS5: shows each result in text, newest first", async () => {
    await renderToday({
      lastBattles: { status: "ok", results: ["win", "draw", "loss", "loss", "win"], ...FRESH },
    });
    const items = panel(LAST).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual(["Win", "Draw", "Loss", "Loss", "Win"]);
    expect(panel(LAST).getByText("Newest first")).toBeTruthy();
  });

  it("says so when no battle is stored", async () => {
    await renderToday({ lastBattles: { status: "ok", results: [], ...FRESH } });
    expect(panel(LAST).getByText("No battles stored yet")).toBeTruthy();
    expect(panel(LAST).queryByRole("list")).toBeNull();
  });
});
