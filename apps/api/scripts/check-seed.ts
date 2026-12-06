// CLI for the seed guard: node apps/api/scripts/check-seed.ts <seed.sql>
// Production tags are the CR_PLAYER_TAG and CR_CLAN_TAG values in wrangler.jsonc that are not in
// the fixtures (the preview env's tags are synthetic and come from the fixtures).
import { readdirSync, readFileSync } from "node:fs";
import { checkSeed } from "./seed-guard.ts";

const seedPath = process.argv[2];
if (!seedPath) throw new Error("usage: check-seed.ts <seed.sql>");
const root = new URL("../../../", import.meta.url);
const fixturesDir = new URL("apps/api/test/fixtures/", root);
const fixtures = readdirSync(fixturesDir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => readFileSync(new URL(f, fixturesDir), "utf8"));
const config = readFileSync(new URL("wrangler.jsonc", root), "utf8");
const known = fixtures.join("\n").toUpperCase();
const production = [...config.matchAll(/"CR_(?:PLAYER|CLAN)_TAG"\s*:\s*"([^"]+)"/g)]
  .map((m) => (m[1] ?? "").toUpperCase())
  .filter((tag) => tag && !known.includes(tag));
if (production.length === 0) throw new Error("No production tags found in wrangler.jsonc");

const problems = checkSeed(readFileSync(seedPath, "utf8"), fixtures, production);
if (problems.length > 0) {
  for (const p of problems) console.error(`::error::Seed rejected: ${p}`);
  process.exit(1);
}
console.log(`Seed check passed: ${seedPath} is data only, with synthetic tags.`);
