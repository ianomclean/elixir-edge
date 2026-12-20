import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const migrations = await readD1Migrations("./migrations");

// Tests run inside workerd with local bindings from wrangler.jsonc, except the owner's Node CLI
// scripts' tests (scripts/**), which run in Node. None of them call the real API.
export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        plugins: [
          cloudflareTest({
            wrangler: { configPath: "../../wrangler.jsonc" },
            miniflare: {
              bindings: {
                TEST_MIGRATIONS: migrations,
                CR_API_KEY: "test-key",
                // Synthetic: the real key is a Wrangler secret that never leaves Cloudflare (FR-019).
                BATTLE_ID_KEY: "test-battle-id-key-not-a-secret",
              },
            },
          }),
        ],
        test: {
          name: "workers",
          include: ["test/**/*.test.ts"],
          setupFiles: ["./test/apply-migrations.ts"],
        },
      },
      {
        test: { name: "scripts", environment: "node", include: ["scripts/**/*.test.ts"] },
      },
    ],
    coverage: {
      provider: "istanbul",
      include: ["src/**"],
      // Constitution quality bar: >= 80% line coverage on ingest and deck-doctor.
      thresholds: { "src/ingest/**": { lines: 80 }, "src/deck-doctor/**": { lines: 80 } },
    },
  },
});
