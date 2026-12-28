// Writes apps/api/openapi.json from the Zod contracts:
//   pnpm --filter @elixir-edge/api openapi
import { writeFileSync } from "node:fs";
import {
  DeckViewSchema,
  EvidenceSchema,
  LadderSchema,
  OverviewSchema,
  WarSchema,
} from "../src/deck-doctor/contract.ts";
import { TodaySchema } from "../src/today/contract.ts";
import { openApiDocument } from "./openapi-document.ts";

const out = new URL("../openapi.json", import.meta.url);
const document = openApiDocument({
  today: TodaySchema,
  overview: OverviewSchema,
  ladder: LadderSchema,
  war: WarSchema,
  deckView: DeckViewSchema,
  evidence: EvidenceSchema,
});
writeFileSync(out, `${JSON.stringify(document, null, 2)}\n`);
console.log("Wrote apps/api/openapi.json");
