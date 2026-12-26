import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { panel, renderToday } from "@/test/render-today";
import { FRESH } from "@/test/today";

const TITLE = "UK clan rank";
const rank = { status: "ok", rank: 119, clansListed: 999, ...FRESH } as const;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the UK rank panel", () => {
  it.each([
    ["US4 AS1: up", { direction: "up", places: 2 }, "Up 2 since midnight"],
    ["down", { direction: "down", places: 1 }, "Down 1 since midnight"],
    ["no change", { direction: "same", places: 0 }, "No change since midnight"],
    ["US4 AS3: new", { direction: "new", places: 0 }, "New on the list since midnight"],
    ["US4 AS4: nothing to compare with", null, "Movement since midnight not available"],
  ] as const)("shows the rank and its movement in words, %s", async (_name, movement, text) => {
    await renderToday({ ukRank: { ...rank, movement } });
    expect(panel(TITLE).getByText("119th in the UK")).toBeTruthy();
    expect(panel(TITLE).getByText(text)).toBeTruthy();
  });

  it("US4 AS2: says Not in the UK top 999, with no movement", async () => {
    await renderToday({ ukRank: { status: "not_listed", clansListed: 999, ...FRESH } });
    expect(panel(TITLE).getByText("Not in the UK top 999")).toBeTruthy();
    expect(panel(TITLE).text()).not.toMatch(/midnight/);
  });
});
