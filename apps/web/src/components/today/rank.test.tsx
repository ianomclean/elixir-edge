import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { panel, renderToday } from "@/test/render-today";
import { FRESH } from "@/test/today";

const TITLE = "Clan UK rank";
const rank = { status: "ok", rank: 119, clansListed: 999, ...FRESH } as const;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the UK rank panel (FR-037)", () => {
  it.each([
    ["up", 12, "12 places since midnight"],
    ["down", 1, "1 place since midnight"],
  ] as const)("shows the rank large, and an arrow %s", async (direction, places, words) => {
    await renderToday({ ukRank: { ...rank, movement: { direction, places } } });
    expect(panel(TITLE).getByText("#119")).toBeTruthy();
    expect(panel(TITLE).getByRole("img", { name: direction })).toBeTruthy();
    expect(panel(TITLE).text()).toContain(words);
  });

  it.each([
    ["no change", { direction: "same", places: 0 }, "No change since midnight"],
    ["new", { direction: "new", places: 0 }, "New on the list since midnight"],
    ["nothing to compare with", null, "Movement since midnight not available"],
  ] as const)("says %s in words, with no arrow", async (_name, movement, words) => {
    await renderToday({ ukRank: { ...rank, movement } });
    expect(panel(TITLE).getByText("#119")).toBeTruthy();
    expect(panel(TITLE).getByText(words)).toBeTruthy();
    expect(panel(TITLE).queryByRole("img")).toBeNull();
  });

  it("says Not in the UK top 999, with no movement", async () => {
    await renderToday({ ukRank: { status: "not_listed", clansListed: 999, ...FRESH } });
    expect(panel(TITLE).getByText("Not in the UK top 999")).toBeTruthy();
    expect(panel(TITLE).text()).not.toMatch(/midnight/);
  });
});
