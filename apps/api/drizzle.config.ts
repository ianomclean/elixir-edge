import { defineConfig } from "drizzle-kit";

// Generates plain SQL migrations for wrangler (`pnpm --filter @elixir-edge/api db:generate`).
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./migrations",
});
