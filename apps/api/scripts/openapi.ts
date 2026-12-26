// Writes apps/api/openapi.json from the Zod contract:
//   pnpm --filter @elixir-edge/api openapi
import { writeFileSync } from "node:fs";
import { TodaySchema } from "../src/today/contract.ts";
import { openApiDocument } from "./openapi-document.ts";

const out = new URL("../openapi.json", import.meta.url);
writeFileSync(out, `${JSON.stringify(openApiDocument(TodaySchema), null, 2)}\n`);
console.log("Wrote apps/api/openapi.json");
