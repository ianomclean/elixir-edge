import type { Page } from "@playwright/test";
import type {
  Evidence,
  Ladder,
  LadderView,
  LevelledCard,
  War,
} from "../apps/api/src/deck-doctor/contract";
import { expect, test } from "./fixtures";
import { expectGoodScreen, openSmall } from "./screens";

// The Deck doctor in every state (specs/006-deck-doctor-v2 SC-002, SC-004, SC-006 to SC-008).
// Responses are mocked, so the figures don't depend on what is stored; the last tests use the real ones.
const IDS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => 26000000 + n);
const DECK = IDS.join("-");
// The longest names in the game, and one that isn't stored.
const NAMES = ["Goblin Demolisher", "Elite Barbarians", "Skeleton Barrel", "Three Musketeers"];
const card = (i: number) => {
  const name = NAMES[i % 5] ?? null;
  const picture = name && `https://api-assets.clashroyale.com/cards/300/${String(i)}.png`;
  return { id: IDS[i] ?? 27000000 + i, name, elixirCost: name ? 4 : null, picture };
};
const cards: LevelledCard[] = IDS.map((_, i) => ({
  ...card(i),
  slot: ([null, "evolution", "hero"] as const)[i % 3] ?? null,
  level: 14,
}));
const [first, , third] = cards as [LevelledCard, LevelledCard, LevelledCard];
const range = {
  battles: 1234,
  from: "2026-06-01T12:00:00.000Z",
  to: "2026-12-09T12:00:00.000Z",
};
const rate = { status: "ok" as const, winPercent: 52, battles: 1234, claim: "battles" };
const swaps: LadderView["swaps"] = {
  battles: 1234,
  claim: "battles",
  items: [
    {
      out: first,
      in: { ...third, id: 27000003, slot: null },
      answers: [26000043],
      reasons: [
        {
          kind: "loss",
          text: "You lose 70% to Skeleton Barrel vs 48% overall, and Three Musketeers answers it",
          evidence: [
            { label: "10 battles against Skeleton Barrel", claim: "card:26000003", battles: 10 },
            { label: "1,234 battles", claim: "battles", battles: 1234 },
          ],
          sample: null,
        },
        {
          kind: "topPlayers",
          text: "Top players win 54% with Three Musketeers in this deck (n=120)",
          evidence: [],
          sample: {
            sampledAt: "2026-12-07T07:15:00.000Z",
            outOfDate: true,
            winCondition: card(2),
          },
        },
        {
          kind: "levels",
          text: "Your Three Musketeers is level 14, the same as Goblin Demolisher. Deck 3.1 → 3.4 elixir",
          evidence: [],
          sample: null,
        },
      ],
    },
  ],
};
const figures = {
  deck: DECK,
  cards,
  winCondition: card(2),
  elixir: { average: 3.1, leftOut: [{ id: 26000005, name: null }] },
  range,
  winRate: rate,
  swaps,
};
const chips = (["winCondition", "smallSpell", "bigSpell", "airDefence", "building"] as const).map(
  (chip, i) => ({
    chip,
    status: (["met", "met", "met", "gap", "unknown"] as const)[i] ?? ("met" as const),
    have: i < 3 ? 1 : 0,
    need: 1,
    cards: i < 3 ? [card(i)] : [],
    metBy: chip === "bigSpell" ? ("bigSpell" as const) : null,
  }),
);
const generatedAt = "2026-12-10T12:00:00.000Z";
const ladder: Ladder = {
  generatedAt,
  deck: {
    ...figures,
    used: 42,
    of: 50,
    elixirComparison: {
      ...figures.elixir,
      battles: 1234,
      claim: "battles",
      sample: { sampledAt: "2026-12-07T07:15:00.000Z", outOfDate: true },
      topPlayers: [{ card: card(2), decks: 12, average: 3.6 }],
    },
    trend: Array.from({ length: 10 }, (_, i) => {
      const day = `2026-12-${String(i + 1).padStart(2, "0")}`;
      return i < 2
        ? { day, status: "too_few" as const, battles: i, needed: 5 }
        : { day, ...rate, winPercent: 40 + i, battles: 20, claim: `days:${day}` };
    }),
    beats: {
      status: "ok",
      overall: { lossPercent: 48, battles: 1234, claim: "battles" },
      cards: [0, 1, 2, 3].map((i) => ({
        card: card(i),
        lossPercent: 71 - i,
        battles: 14,
        claim: `card:${String(card(i).id)}`,
      })),
    },
    chips,
    unclassified: [{ id: 26000005, name: null }],
  },
};
const war: War = {
  generatedAt,
  week: "this",
  decks: ([1, 2, 3, 4] as const).map((number) => ({
    ...figures,
    number,
    playedToday: number < 3,
    winRate: number === 4 ? { status: "too_few" as const, battles: 3, needed: 5 } : rate,
  })),
  shared: [
    { card: card(0), decks: [1, 3] },
    { card: card(1), decks: [1, 2, 4] },
  ],
  differentCards: 29,
  selected: 3,
};
const evidence: Evidence = {
  claim: "card:26000003",
  card: card(2),
  deck: cards,
  mode: "ladder_pol",
  total: 60,
  page: 2,
  pages: 3,
  battles: Array.from({ length: 25 }, () => ({
    time: "2026-12-09T12:00:00.000Z",
    mode: "ladder_pol" as const,
    result: "loss" as const,
    ownCrowns: 0,
    opponentCrowns: 3,
    own: cards,
    opponents: [cards],
  })),
};
const noWar: War = {
  generatedAt,
  week: "last",
  decks: [],
  shared: [],
  differentCards: 0,
  selected: 1,
};

const BATTLES = `/battles?claim=card:26000003&deck=${DECK}&mode=ladder_pol`;
const STATES = [
  { name: "the Ladder deck", path: "", body: ladder, shows: "What beats this deck" },
  {
    name: "no Ladder deck yet",
    path: "",
    body: { generatedAt, deck: null },
    shows: "No ladder battles yet",
  },
  { name: "the War decks", path: "?tab=war", body: war, shows: "This week" },
  { name: "no war decks yet", path: "?tab=war", body: noWar, shows: "No war decks yet" },
  {
    name: "the battles behind a claim",
    path: `${BATTLES}&page=2`,
    body: evidence,
    shows: "Page 2 of 3",
  },
  { name: "the request failed", path: "", body: null, shows: "Can't load your figures" },
];

const mock = (page: Page, body: object | null) =>
  page.route(/\/api\/deck-doctor/, (route) =>
    route.fulfill({ status: body ? 200 : 500, json: body ?? {} }),
  );

for (const { name, path, body, shows } of STATES) {
  test(`US5 AS1, US5 AS4: ${name}: accessible, and fits at 360 px`, async ({ page }) => {
    await mock(page, body);
    await openSmall(page, `/deck-doctor${path}`, shows);
    await expectGoodScreen(page);
  });
}

test("US5 AS1: the tab bar opens the deck doctor, and a figure opens its battles", async ({
  page,
}) => {
  await page.route("**/api/deck-doctor/ladder", (route) => route.fulfill({ json: ladder }));
  await page.route("**/api/deck-doctor/battles?**", (route) => route.fulfill({ json: evidence }));
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "Screens" });
  await tabs.getByRole("link", { name: "Deck doctor" }).click();
  await expect(tabs.getByRole("link", { name: "Deck doctor" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const request = page.waitForRequest("**/api/deck-doctor/battles?**");
  await page
    .getByRole("region", { name: "What beats this deck" })
    .getByRole("link", { name: "tap to see them" })
    .first()
    .click();
  const query = new URL((await request).url()).searchParams;
  expect(query.get("claim")).toBe("card:26000001");
  expect(query.get("mode")).toBe("ladder_pol");
  expect(query.get("deck")).toBe(DECK);
  await expect(page.getByText("Page 2 of 3")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("region", { name: "What beats this deck" })).toBeVisible();
});

test("US5 AS2: an explanation opens and closes by keyboard", async ({ page }) => {
  await mock(page, ladder);
  await page.goto("/deck-doctor");
  const button = page.getByRole("button", { name: "Which battles count?" });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText(/1 June 2026/).first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-expanded", "false");
});

// Under the Worker's real headers, which could stop the new page (FR-019).
test("the copy button opens the game's link with the 8 new cards", async ({ page, context }) => {
  await context.route("https://link.clashroyale.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>The game</title>" }),
  );
  await mock(page, ladder);
  await page.goto("/deck-doctor");
  const opened = context.waitForEvent("page");
  await page.getByRole("link", { name: "Copy new deck to Clash Royale" }).click();
  const link = new URL((await opened).url());
  expect(link.origin + link.pathname).toBe("https://link.clashroyale.com/deck/en");
  expect(link.searchParams.get("deck")).toBe([27000003, ...IDS.slice(1)].join(";"));
});

test("pictures that arrive late move nothing (SC-006)", async ({ page, context }) => {
  let arrive: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (arrive = resolve));
  await context.route("https://api-assets.clashroyale.com/**", async (route) => {
    await held;
    await route.fallback();
  });
  await mock(page, ladder);
  await openSmall(page, "/deck-doctor", "What beats this deck");
  const places = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("section, img, li")].map((e) => {
        const { top, height } = e.getBoundingClientRect();
        return [Math.round(top), Math.round(height)];
      }),
    );
  await page.evaluate(() => document.fonts.ready);
  const before = await places();
  arrive();
  await expect
    .poll(() =>
      page
        .locator("img")
        .first()
        .evaluate((i: HTMLImageElement) => i.naturalWidth),
    )
    .toBe(285);
  expect(await places()).toEqual(before);
});

// SC-006's 2 seconds, with the processor slowed 4 times to stand in for a mid-range phone.
for (const path of ["/deck-doctor", "/deck-doctor?tab=war"]) {
  test(`the real ${path} shows its figures in under 2 seconds`, async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const loaded = async () => {
      await expect(page.getByRole("navigation", { name: "Screens" })).toBeVisible();
      await expect(page.getByText("Loading…")).toHaveCount(0);
      await expect(page.getByRole("alert")).toHaveCount(0);
    };
    // Warm-up: a first start of the Worker or the browser isn't what is measured.
    await page.goto(path);
    await loaded();
    const started = Date.now();
    await page.goto(path);
    await loaded();
    expect(Date.now() - started).toBeLessThan(2000);
  });
}

test("the real API answers both tabs, refuses an unknown claim, and has no old view", async ({
  request,
}) => {
  expect((await request.get("/api/deck-doctor/ladder")).status()).toBe(200);
  expect((await request.get("/api/deck-doctor/war")).status()).toBe(200);
  expect((await request.get("/api/deck-doctor/battles?claim=x")).status()).toBe(400);
  expect((await request.get("/api/deck-doctor/decks/x")).status()).toBe(404);
});
