import { cleanup } from "@testing-library/react";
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

const TITLE = "Since midnight";
const record = { status: "ok", wins: 3, losses: 2, draws: 0, battles: 5, ...FRESH } as const;
const parts = () =>
  panel(TITLE)
    .getAllByTestId("ring")
    .map((c) => c.getAttribute("class"));

describe("since midnight (FR-028)", () => {
  it("US4 AS4: shows 3–2 in a ring of blue and orange, with the counts under it", async () => {
    await renderToday({ record });
    expect(panel(TITLE).getByText("3–2")).toBeTruthy();
    expect(panel(TITLE).getByText("3 won · 2 lost · 5 battles")).toBeTruthy();
    expect(parts()).toEqual(["fill-none stroke-win", "fill-none stroke-loss"]);
  });

  it("shares the ring out by the counts", async () => {
    await renderToday({ record: { ...record, wins: 1, losses: 3, battles: 4 } });
    const [won = 0, lost = 0] = panel(TITLE)
      .getAllByTestId("ring")
      .map((c) => Number.parseFloat(c.getAttribute("stroke-dasharray") ?? ""));
    // Each is short of its share by the gap of 3.
    expect((lost + 3) / (won + 3)).toBeCloseTo(3);
  });

  it("adds draws when there are any", async () => {
    await renderToday({ record: { ...record, wins: 1, losses: 1, draws: 1, battles: 3 } });
    expect(panel(TITLE).getByText("1 won · 1 lost · 1 drawn · 3 battles")).toBeTruthy();
    expect(parts()).toHaveLength(3);
  });

  it("is one whole ring when every battle was won", async () => {
    await renderToday({ record: { ...record, wins: 1, losses: 0, battles: 1 } });
    expect(parts()).toEqual(["fill-none stroke-win"]);
    expect(panel(TITLE).getByText("1 won · 0 lost · 1 battle")).toBeTruthy();
  });

  it("says No battles yet today, with no ring or figures", async () => {
    await renderToday({ record: { ...record, wins: 0, losses: 0, battles: 0 } });
    expect(panel(TITLE).getByText("No battles yet today")).toBeTruthy();
    expect(panel(TITLE).queryByTestId("ring")).toBeNull();
  });
});
