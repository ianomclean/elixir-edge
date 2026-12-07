import { defineConfig } from "vitest/config";

// Mutation testing (Stryker) runs only the stats modules' tests, in plain Node: stats code is pure
// functions over stored battles, with no Worker bindings, so it doesn't need workerd.
export default defineConfig({
  test: {
    environment: "node",
    include: ["test/battles/**/*.test.ts", "test/deck-doctor/**/*.test.ts"],
  },
});
