import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against the real Worker (`wrangler dev`) serving the web build, with a
// local D1 database and a local stand-in for Cloudflare Access (apps/api/scripts/local-access.ts).
// No calls are made to the game API.
export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: "http://localhost:8787", trace: "retain-on-failure" },
  projects: [{ name: "mobile-chromium", use: { ...devices["Pixel 7"] } }],
  webServer: {
    command:
      "pnpm build && pnpm db:migrate:local && node apps/api/scripts/local-access.ts wrangler dev --port 8787",
    // Playwright treats 403 as "up": without a token the Worker answers 403.
    url: "http://localhost:8787/api/health",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
