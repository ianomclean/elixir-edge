import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToday } from "@/test/render-today";
import { FRESH } from "@/test/today";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const trophies = { status: "ok", trophies: 6560, change: 54, ...FRESH } as const;
const header = () => within(screen.getByRole("banner"));
const text = () => screen.getByRole("banner").textContent;

describe("the header (FR-026)", () => {
  it("shows the UK date above the title, and trophies with the change today", async () => {
    await renderToday({ trophies });
    expect(header().getByText("Thursday 10 December")).toBeTruthy();
    expect(header().getByRole("heading", { level: 1, name: "Today" })).toBeTruthy();
    expect(header().getByText("6,560")).toBeTruthy();
    expect(text()).toContain("54 trophies today");
    expect(header().getByRole("img", { name: "up" }).className).toContain("text-good");
  });

  it("points down in orange", async () => {
    await renderToday({ trophies: { ...trophies, change: -1045 } });
    expect(text()).toContain("1,045 trophies today");
    expect(header().getByRole("img", { name: "down" }).className).toContain("text-loss");
  });

  it.each([
    [0, "No change today"],
    [null, "Change today not available"],
  ])("says a change of %s in words, with no arrow", async (change, words) => {
    await renderToday({ trophies: { ...trophies, change } });
    expect(text()).toContain(words);
    expect(header().queryByRole("img")).toBeNull();
  });

  it("keeps the fetch time behind a tap", async () => {
    await renderToday({ trophies });
    expect(text()).not.toContain("11:45");
    fireEvent.click(header().getByRole("button", { name: "When was this fetched?" }));
    expect(text()).toContain("Fetched 11:45");
  });

  it("still shows the date with no trophies stored", async () => {
    await renderToday({});
    expect(text()).toContain("Thursday 10 December");
    expect(text()).toContain("No trophy data yet.");
  });
});
