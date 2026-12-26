import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// The Today screen in every state (specs/003-today-screen SC-001, SC-006, FR-022). The response is
// mocked, so the figures don't depend on what is stored; the last test uses the real one.
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const NOTICE = /not affiliated with, endorsed, sponsored, or specifically approved by Supercell/;
const TITLES = [
  "War decks today",
  "River race position",
  "Since midnight",
  "Last 5 battles",
  "Nemesis card",
  "UK clan rank",
  "Latest news",
];

const fresh = { fetchedAt: "2026-12-10T11:45:00.000Z", stale: false };
const old = { fetchedAt: "2026-12-09T11:45:00.000Z", stale: true };
const filled = {
  generatedAt: "2026-12-10T12:00:00.000Z",
  war: { status: "war_day", decksLeft: 3, endsAt: "2026-12-11T09:45:00.000Z", ...fresh },
  race: { status: "ok", position: 2, joint: true, clans: 5, ...fresh },
  trophies: { status: "ok", trophies: 9000, change: -31, ...old },
  record: { status: "ok", wins: 5, losses: 3, draws: 1, battles: 9, ...fresh },
  lastBattles: { status: "ok", results: ["win", "loss", "draw", "win", "loss"], ...fresh },
  nemesis: {
    status: "ok",
    card: "Mega Knight",
    lossPercent: 75,
    battles: 8,
    overallLossPercent: 50,
    overallBattles: 20,
    ...fresh,
  },
  ukRank: {
    status: "ok",
    rank: 119,
    clansListed: 999,
    movement: { direction: "up", places: 2 },
    ...fresh,
  },
  headline: {
    status: "ok",
    // The longest title allowed, with a word too long for one line.
    title: `${"W".repeat(60)} ${"season update ".repeat(10)}`.slice(0, 200).trim(),
    publishedOn: "2026-12-01",
    link: "https://supercell.com/en/games/clashroyale/blog/",
    stale: true,
  },
};
const everyPanel = (status: string) =>
  Object.fromEntries(
    Object.entries(filled).map(([k, v]) => [k, k === "generatedAt" ? v : { status }]),
  );

const mock = (page: Page, body: object, status = 200) =>
  page.route("**/api/today", (route) => route.fulfill({ status, json: body }));

const STATES = [
  { name: "every panel filled", body: filled, status: 200, shows: "3 of 4 war decks left" },
  { name: "every panel failed", body: everyPanel("error"), status: 200, shows: "Can't load this" },
  { name: "nothing stored yet", body: everyPanel("no_data"), status: 200, shows: "yet" },
  { name: "the request failed", body: {}, status: 500, shows: "Can't load this" },
];

for (const { name, body, status, shows } of STATES) {
  test(`with ${name}: accessible, and no sideways scroll at 360 px`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await mock(page, body, status);
    await page.goto("/");
    await expect(page.getByText(shows).first()).toBeVisible();
    for (const title of TITLES)
      await expect(page.getByRole("region", { name: title })).toBeVisible();
    await expect(page.getByTestId("fan-content-notice")).toHaveText(NOTICE);
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(results.violations.map((v) => `${v.id} (${v.impact ?? "?"}): ${v.help}`)).toEqual([]);
  });
}

// SC-001's 2 seconds, with the processor slowed 4 times to stand in for a mid-range phone.
test("the real screen shows its figures in under 2 seconds", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  // Warm-up: a first start of the Worker or the browser isn't what is measured.
  await page.goto("/");
  await expect(page.getByText("Loading…")).toHaveCount(0);
  const started = Date.now();
  await page.goto("/");
  await expect(page.getByRole("region", { name: "War decks today" })).toBeVisible();
  await expect(page.getByText("Loading…")).toHaveCount(0);
  expect(Date.now() - started).toBeLessThan(2000);
});
