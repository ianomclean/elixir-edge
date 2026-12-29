import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Today } from "@/lib/use-today";
import { panel, renderToday } from "@/test/render-today";
import { FRESH } from "@/test/today";

type Battle = Extract<Today["lastBattles"], { status: "ok" }>["battles"][number];

const TITLE = "Last 5 battles";
const card = {
  id: 26000021,
  name: "Hog Rider",
  elixirCost: 4,
  picture: "https://api-assets.clashroyale.com/cards/300/hog.png",
};
const battle: Battle = {
  time: "2026-12-10T10:42:00.000Z",
  result: "win",
  ownCrowns: 3,
  opponentCrowns: 1,
  mode: "ladder",
  trophyChange: 30,
  opponent: { status: "win_condition", card },
};
/** The rows of the screen with these battles stored. */
async function rows(...battles: Partial<Battle>[]) {
  const list = battles.map((b) => ({ ...battle, ...b }));
  await renderToday({ lastBattles: { status: "ok", battles: list, ...FRESH } });
  return panel(TITLE).getAllByRole("listitem");
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the last 5 battles (FR-031)", () => {
  it("US4 AS6: shows W, 3–1 · Ladder, the UK time, vs Hog Rider with its picture, and +30", async () => {
    const [row] = await rows({});
    expect(row?.textContent).toBe("WWin3–1 · Ladder10:42 · vs Hog Rider+30 trophies");
    expect(row?.querySelector("img")?.getAttribute("alt")).toBe("Hog Rider");
    expect(row?.querySelector(".bg-win")).toBeTruthy();
  });

  it("shows L on orange and D on a neutral colour, newest first", async () => {
    const [loss, draw] = await rows(
      { result: "loss", ownCrowns: 0, trophyChange: -29 },
      { result: "draw", mode: "path_of_legends", ownCrowns: 1, trophyChange: 0 },
    );
    expect(loss?.textContent).toMatch(/^LLoss0–1 · Ladder.*−29 trophies$/);
    expect(loss?.querySelector(".bg-loss")).toBeTruthy();
    expect(draw?.textContent).toMatch(/^DDraw1–1 · Path of Legends.*Rider0 trophies$/);
    expect(draw?.querySelector(".bg-win, .bg-loss")).toBeNull();
  });

  it("gives the date of a battle that wasn't today", async () => {
    const [row] = await rows({ time: "2026-12-09T20:05:00.000Z" });
    expect(row?.textContent).toContain("9 Dec, 20:05 · vs Hog Rider");
  });

  it.each(["none", "not_shown"] as const)(
    "US4 AS7: names no win condition and shows no picture when %s",
    async (status) => {
      const [row] = await rows({ mode: "war", opponent: { status } });
      expect(row?.textContent).toBe("WWin3–1 · War10:42+30 trophies");
      expect(row?.querySelector("img")).toBeNull();
    },
  );

  it("US4 AS8: leaves the trophy change empty, never 0, when none is stored", async () => {
    const [row] = await rows({ trophyChange: null });
    expect(row?.textContent).toMatch(/vs Hog Rider$/);
  });

  it("says so when no battle is stored", async () => {
    await renderToday({ lastBattles: { status: "ok", battles: [], ...FRESH } });
    expect(panel(TITLE).getByText("No battles stored yet")).toBeTruthy();
  });
});
