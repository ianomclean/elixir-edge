import { cleanup, fireEvent } from "@testing-library/react";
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

const TITLE = "Today's nemesis";
const nemesis = {
  status: "ok",
  card: {
    id: 26000055,
    name: "Mega Knight",
    elixirCost: 7,
    picture: "https://api-assets.clashroyale.com/cards/300/mk.png",
  },
  lossPercent: 75,
  losses: 6,
  battles: 8,
  overallLossPercent: 50,
  overallBattles: 20,
  ...FRESH,
} as const;

describe("today's nemesis (FR-029)", () => {
  it("US4 AS5: shows the picture, 6 of 8 lost in the last 30 days, and the way to its fix", async () => {
    await renderToday({ nemesis });
    expect(panel(TITLE).getByRole("img", { name: "Mega Knight" })).toBeTruthy();
    expect(panel(TITLE).getByText("6 of 8")).toBeTruthy();
    expect(panel(TITLE).getByText("battles lost against it")).toBeTruthy();
    expect(panel(TITLE).getByText("last 30 days")).toBeTruthy();
    expect(panel(TITLE).getByRole("link", { name: "See the fix" }).getAttribute("href")).toBe(
      "/deck-doctor?answer=26000055",
    );
  });

  it("keeps the overall loss rate and its battles behind a tap", async () => {
    await renderToday({ nemesis });
    expect(panel(TITLE).text()).not.toMatch(/%/);
    fireEvent.click(panel(TITLE).getByRole("button", { name: "Compared with your other battles" }));
    expect(
      panel(TITLE).getByText("You lost 75% of 8 battles against it, and 50% of 20 battles overall"),
    ).toBeTruthy();
  });

  it.each([
    ["too_few_battles", "Too few battles to tell", /^No card has been in 6 or more/],
    ["none_above_overall", "No card stands out", /^No card beats you more often/],
  ] as const)("says why there is no card (%s), with no fix", async (reason, words, why) => {
    await renderToday({ nemesis: { status: "none", reason, ...FRESH } });
    expect(panel(TITLE).getByText(words)).toBeTruthy();
    fireEvent.click(panel(TITLE).getByRole("button", { name: "Why is there no nemesis?" }));
    expect(panel(TITLE).getByText(why)).toBeTruthy();
    expect(panel(TITLE).queryByRole("link")).toBeNull();
  });

  it("says the card's name is not available yet", async () => {
    await renderToday({ nemesis: { status: "name_unavailable", ...FRESH } });
    expect(panel(TITLE).getByText("The card's name is not available yet.")).toBeTruthy();
    expect(panel(TITLE).queryByRole("link")).toBeNull();
  });
});
