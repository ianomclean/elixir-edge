import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { panel, renderToday } from "@/test/render-today";

const TITLE = "News";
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

describe("the headline panel (FR-037)", () => {
  it("shows the icon, the post's date and the title as a link, with no opener or referrer", async () => {
    await renderToday({ headline });
    const link = panel(TITLE).getByRole("link");
    expect(link.textContent).toContain("Test post");
    expect(panel(TITLE).getByText("1 December 2026")).toBeTruthy();
    expect(panel(TITLE).getByTestId("news-icon")).toBeTruthy();
    expect(link.getAttribute("href")).toBe(headline.link);
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("shows markup in a title as plain text", async () => {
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
