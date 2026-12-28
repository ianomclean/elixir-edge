import { defineConfig } from "vitest/config";

// Mutation testing (Stryker) runs only the stats modules' tests, in plain Node: stats code is pure
// functions over stored battles, with no Worker bindings, so it doesn't need workerd.
// src/battles/store.ts is D1 I/O, not stats: its tests need workerd, so they run in `pnpm test`
// only, and stryker.config.json doesn't mutate it. The same goes for the Today screen's contract,
// loaders and route (src/today), and the deck doctor's (src/deck-doctor).
export default defineConfig({
  test: {
    environment: "node",
    include: [
      "test/battles/**/*.test.ts",
      "test/cards/**/*.test.ts",
      "test/deck-doctor/**/*.test.ts",
      "test/today/{uk-time,freshness,war-day,race-position,rank-movement}.test.ts",
    ],
    exclude: [
      "test/battles/store.test.ts",
      // Through D1 and the routes, so they need workerd.
      "test/deck-doctor/{overview,deck-view,matchups,evidence,make-up,level-gap,timing,advice,ladder-view,ladder-ideas,war-view}.test.ts",
      "test/deck-doctor/{scale,privacy}.test.ts",
    ],
  },
});
