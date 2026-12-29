import type { Page } from "@playwright/test";
import type { Today } from "../apps/api/src/today/contract";
import { expect, test } from "./fixtures";
import { expectGoodScreen, openSmall } from "./screens";

// The Today screen in every state (specs/003-today-screen SC-001, SC-006, FR-022; specs/006-deck-
// doctor-v2 SC-006 to SC-008). The response is mocked, so the figures don't depend on what is stored;
// the last test uses the real one.
const TITLES = [
  "Clan war",
  "Since midnight",
  "Today's nemesis",
  "Last 5 battles",
  "News",
  "Clan UK rank",
];

const fresh = { fetchedAt: "2026-12-10T11:45:00.000Z", stale: false };
const old = { fetchedAt: "2026-12-09T11:45:00.000Z", stale: true };
const card = (id: number, name: string) => ({
  id,
  name,
  elixirCost: 5,
  picture: `https://api-assets.clashroyale.com/cards/300/${String(id)}.png`,
});
const battle = {
  time: "2026-12-09T19:42:00.000Z",
  result: "win" as const,
  ownCrowns: 3,
  opponentCrowns: 1,
  mode: "path_of_legends" as const,
  trophyChange: 31,
  opponent: { status: "win_condition" as const, card: card(26000059, "Royal Hogs") },
};
const filled: Today = {
  generatedAt: "2026-12-10T12:00:00.000Z",
  war: { status: "war_day", decksLeft: 3, endsAt: "2026-12-11T09:45:00.000Z", ...fresh },
  race: {
    status: "ok",
    position: 2,
    joint: true,
    clans: 5,
    // The longest name allowed, with no space to break at.
    bars: [5200, 4600, 4600, 900, 0].map((fame, i) => ({
      name: "W".repeat(15),
      fame,
      own: i === 1,
    })),
    ...fresh,
  },
  trophies: { status: "ok", trophies: 12345, change: -131, ...old },
  record: { status: "ok", wins: 15, losses: 13, draws: 1, battles: 29, ...fresh },
  lastBattles: {
    status: "ok",
    battles: [
      battle,
      { ...battle, result: "loss", mode: "war", trophyChange: null },
      { ...battle, result: "draw", mode: "other", opponent: { status: "not_shown" } },
      { ...battle, mode: "ladder", opponent: { status: "none" } },
      battle,
    ],
    ...fresh,
  },
  nemesis: {
    status: "ok",
    card: card(26000043, "Elite Barbarians"),
    lossPercent: 75,
    losses: 6,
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
/** Each panel's own words for having nothing to show. */
const quiet: Today = {
  ...filled,
  war: { status: "training", ...fresh },
  trophies: { status: "ok", trophies: 9000, change: null, ...fresh },
  record: { status: "ok", wins: 0, losses: 0, draws: 0, battles: 0, ...fresh },
  lastBattles: { status: "ok", battles: [], ...fresh },
  nemesis: { status: "none", reason: "none_above_overall", ...fresh },
  ukRank: { status: "not_listed", clansListed: 999, ...fresh },
};

const mock = (page: Page, body: object, status = 200) =>
  page.route("**/api/today", (route) => route.fulfill({ status, json: body }));

const STATES = [
  { name: "every panel filled", body: filled, status: 200, shows: "3 war decks left today." },
  { name: "nothing to report", body: quiet, status: 200, shows: "No war today" },
  { name: "every panel failed", body: everyPanel("error"), status: 200, shows: "Can't load this" },
  { name: "nothing stored yet", body: everyPanel("no_data"), status: 200, shows: "yet" },
  { name: "the request failed", body: {}, status: 500, shows: "Can't load this" },
];

for (const { name, body, status, shows } of STATES) {
  test(`US5 AS4: with ${name}: accessible, and fits at 360 px`, async ({ page }) => {
    await mock(page, body, status);
    await openSmall(page, "/", shows);
    for (const title of TITLES)
      await expect(page.getByRole("region", { name: title })).toBeVisible();
    await expectGoodScreen(page);
  });
}

test("US4 AS5: See the fix opens the nemesis's fix", async ({ page }) => {
  await mock(page, filled);
  await page.goto("/");
  await page.getByRole("link", { name: "See the fix" }).click();
  await expect(page).toHaveURL(/\/deck-doctor\?answer=26000043$/);
});

// SC-006's 2 seconds, with the processor slowed 4 times to stand in for a mid-range phone.
test("the real screen shows its figures in under 2 seconds", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  // Warm-up: a first start of the Worker or the browser isn't what is measured.
  await page.goto("/");
  await expect(page.getByText("Loading…")).toHaveCount(0);
  const started = Date.now();
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Clan war" })).toBeVisible();
  await expect(page.getByText("Loading…")).toHaveCount(0);
  expect(Date.now() - started).toBeLessThan(2000);
});
