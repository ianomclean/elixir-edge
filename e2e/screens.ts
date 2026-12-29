// What every state of every screen must meet at 360 px (specs/006-deck-doctor-v2 SC-007, SC-008).
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const NOTICE = /not affiliated with, endorsed, sponsored, or specifically approved by Supercell/;

/** Opens a path on the smallest phone, and waits until it shows this text. */
export async function openSmall(page: Page, path: string, shows: string) {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(path);
  await expect(page.getByText(shows).first()).toBeVisible();
}

/** Text that takes more than three lines, except the notice, a headline and what a tap opened. */
const longTexts = (page: Page) =>
  page.evaluate(() => {
    const long: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    while (walker.nextNode()) {
      const element = walker.currentNode as HTMLElement;
      const hasText = [...element.childNodes].some(
        (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
      );
      if (!hasText || element.closest("footer, .sr-only, a[target=_blank]")) continue;
      const range = document.createRange();
      range.selectNodeContents(element);
      // Without the lines a clamped element cuts off.
      const { bottom } = element.getBoundingClientRect();
      const shown = [...range.getClientRects()].filter((r) => r.top + r.height / 2 < bottom);
      const lines = new Set(shown.map((r) => Math.round(r.bottom / 8)));
      if (lines.size > 3) long.push(`${String(lines.size)} lines: ${element.textContent}`);
    }
    return long;
  });

/** The tab bar is at the bottom of the window, and the page's end can be scrolled clear of it. */
async function expectClearTabBar(page: Page) {
  const bar = page.getByRole("navigation", { name: "Screens" });
  const height = page.viewportSize()?.height ?? 0;
  const box = await bar.boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeCloseTo(height, 0);
  await page.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight);
  });
  const end = await page.locator("footer").boundingBox();
  // Scrolling stops at a whole pixel, so up to one of the footer's empty edge can be left.
  expect((end?.y ?? 0) + (end?.height ?? 0)).toBeLessThan((box?.y ?? 0) + 1);
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
}

/** Accessible, no sideways scroll, no long text, a clear tab bar, the notice and a safe title. */
export async function expectGoodScreen(page: Page) {
  await expect(page.getByTestId("fan-content-notice")).toHaveText(NOTICE);
  await expect(page).toHaveTitle(/^(?!.*(clash|royale|supercell)).*Elixir Edge$/i);
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  expect(await longTexts(page)).toEqual([]);
  await expectClearTabBar(page);
  const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(results.violations.map((v) => `${v.id} (${v.impact ?? "?"}): ${v.help}`)).toEqual([]);
}
