import { defineConfig } from "vitest/config";

// Mutation testing (Stryker) runs only the stats modules' tests, in plain Node: stats code is pure
// functions over stored battles, with no Worker bindings, so it doesn't need workerd.
// src/battles/store.ts is D1 I/O, not stats: its tests need workerd, so they run in `pnpm test`
// only, and stryker.config.json doesn't mutate it.
export default defineConfig({
  test: {
    environment: "node",
    include: ["test/battles/**/*.test.ts", "test/deck-doctor/**/*.test.ts"],
    exclude: ["test/battles/store.test.ts"],
  },
});
