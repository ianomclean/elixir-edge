import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { panel, renderToday } from "@/test/render-today";

const TITLE = "Latest news";
const headline = {
  status: "ok",
  title: "Test post",
  publishedOn: "2026-12-01",
  link: "https://supercell.com/en/post/",
  stale: false,
} as const;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the headline panel", () => {
  it("US5 AS1: links the title and date to the post, with no opener or referrer", async () => {
    await renderToday({ headline });
    const link = panel(TITLE).getByRole("link");
    expect(link.textContent).toContain("Test post");
    expect(link.textContent).toContain("1 December 2026");
    expect(link.getAttribute("href")).toBe(headline.link);
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("US5 AS3: shows markup in a title as plain text", async () => {
    await renderToday({ headline: { ...headline, title: '<img src="x" onerror="y"> New' } });
    const link = panel(TITLE).getByRole("link");
    expect(link.textContent).toContain('<img src="x" onerror="y"> New');
    expect(link.querySelector("img")).toBeNull();
  });

  it("says when the news is out of date, and shows no fetch time (FR-011)", async () => {
    await renderToday({ headline: { ...headline, stale: true } });
    expect(panel(TITLE).getByText("Out of date")).toBeTruthy();
    expect(panel(TITLE).text()).not.toMatch(/Fetched/);
  });
});
