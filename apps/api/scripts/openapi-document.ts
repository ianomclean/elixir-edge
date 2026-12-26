// The OpenAPI document of the app's contract routes, built from their Zod schemas. Pure;
// scripts/openapi.ts writes it to apps/api/openapi.json, which CI compares for breaking changes.
import { z } from "zod";

export function openApiDocument(today: z.ZodType) {
  return {
    openapi: "3.0.3",
    info: { title: "Elixir Edge API", version: "0.1.0" },
    paths: {
      "/api/today": {
        get: {
          operationId: "getToday",
          summary: "The Today screen's data",
          description:
            "Needs a Cloudflare Access token. Always 200: each panel's status says whether it has data.",
          responses: {
            "200": {
              description: "Every panel",
              content: {
                "application/json": { schema: z.toJSONSchema(today, { target: "openapi-3.0" }) },
              },
            },
            "403": { description: "No valid Access token" },
          },
        },
      },
    },
  };
}
