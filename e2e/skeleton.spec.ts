import { expect, test } from "@playwright/test";

const NOTICE =
  "This content is not affiliated with, endorsed, sponsored, or specifically approved by Supercell and Supercell is not responsible for it. For more information see Supercell's Fan Content Policy: www.supercell.com/fan-content-policy.";
const BANNED = /clash|royale|supercell/i;

test("home page shows the app, API health and the fan-content notice", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Elixir Edge");
  await expect(page.getByTestId("health")).toHaveText(/API v\d+\.\d+\.\d+ · database ok/);
  await expect(page.getByTestId("fan-content-notice")).toHaveText(NOTICE);
});

test("unknown client routes still render the layout and notice", async ({ page }) => {
  await page.goto("/some/deep/link");
  await expect(page.getByTestId("fan-content-notice")).toHaveText(NOTICE);
});

test("title and web manifest contain no banned trademarks", async ({ page, request }) => {
  await page.goto("/");
  expect(await page.title()).not.toMatch(BANNED);
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBeTruthy();
  const manifest: unknown = await (await request.get(href ?? "")).json();
  expect(manifest).toMatchObject({ name: "Elixir Edge", display: "standalone" });
  expect(JSON.stringify(manifest)).not.toMatch(BANNED);
});

test("GET /api/health returns version and database status", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ db: "ok", version: expect.any(String) });
});
