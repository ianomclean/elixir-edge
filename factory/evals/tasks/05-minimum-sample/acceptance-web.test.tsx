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

describe("the nemesis panel's wording", () => {
  it("names the new minimum, 5 battles", async () => {
    await renderToday({ nemesis: { status: "none", reason: "too_few_battles", ...FRESH } });
    const text = panel("Nemesis card").text();
    expect(text).toMatch(/\b(5|five)\b/i);
    expect(text).not.toMatch(/\b(6|six)\b/i);
  });
});
