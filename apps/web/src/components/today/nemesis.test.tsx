import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { panel, renderToday } from "@/test/render-today";
import { FRESH } from "@/test/today";

const TITLE = "Nemesis card";
const noFigures = () => {
  expect(panel(TITLE).text().replace("Fetched 11:45", "")).not.toMatch(/%|\d battles?/);
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the nemesis panel", () => {
  it("US3 AS1: shows the card and both rates with their battles, for the last 30 days", async () => {
    await renderToday({
      nemesis: {
        status: "ok",
        card: "Mega Knight",
        lossPercent: 75,
        battles: 8,
        overallLossPercent: 50,
        overallBattles: 20,
        ...FRESH,
      },
    });
    for (const text of [
      "Mega Knight",
      "75% lost, 8 battles",
      "50% lost overall, 20 battles",
      "Last 30 days",
    ]) {
      expect(panel(TITLE).getByText(text)).toBeTruthy();
    }
  });

  it.each([
    ["too_few_battles", "No card has been in 6 or more of your battles in the last 30 days."],
    [
      "none_above_overall",
      "No card beats you more often than your overall loss rate in the last 30 days.",
    ],
  ] as const)("US3 AS3: says why there is no card (%s), with no figures", async (reason, text) => {
    await renderToday({ nemesis: { status: "none", reason, ...FRESH } });
    expect(panel(TITLE).getByText(text)).toBeTruthy();
    expect(panel(TITLE).text()).not.toMatch(/%/);
  });

  it("US3 AS5: says the card's name is not available yet, with no figures", async () => {
    await renderToday({ nemesis: { status: "name_unavailable", ...FRESH } });
    expect(panel(TITLE).getByText("The card's name is not available yet.")).toBeTruthy();
    noFigures();
  });
});
