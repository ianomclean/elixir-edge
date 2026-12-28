// The OpenAPI document of the app's contract routes, built from their Zod schemas. Pure;
// scripts/openapi.ts writes it to apps/api/openapi.json, which CI compares for breaking changes.
import { z } from "zod";

export interface Contracts {
  today: z.ZodType;
  overview: z.ZodType;
  ladder: z.ZodType;
  war: z.ZodType;
  deckView: z.ZodType;
  evidence: z.ZodType;
}

const json = (schema: z.ZodType) => ({
  "application/json": { schema: z.toJSONSchema(schema, { target: "openapi-3.0" }) },
});
const query = (name: string, type: "string" | "integer", required = false) => ({
  name,
  in: "query",
  required,
  schema: { type },
});
const forbidden = { "403": { description: "No valid Access token" } };

export function openApiDocument({ today, overview, ladder, war, deckView, evidence }: Contracts) {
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
            "200": { description: "Every panel", content: json(today) },
            ...forbidden,
          },
        },
      },
      "/api/deck-doctor": {
        get: {
          operationId: "getDeckDoctor",
          summary: "The deck doctor over every deck the owner has played",
          description: "Needs a Cloudflare Access token.",
          responses: {
            "200": { description: "All decks", content: json(overview) },
            ...forbidden,
          },
        },
      },
      "/api/deck-doctor/ladder": {
        get: {
          operationId: "getDeckDoctorLadder",
          summary: "The owner's Ladder deck: how it is doing and what beats it",
          description: "Needs a Cloudflare Access token.",
          responses: {
            "200": { description: "The Ladder deck tab", content: json(ladder) },
            ...forbidden,
          },
        },
      },
      "/api/deck-doctor/war": {
        get: {
          operationId: "getDeckDoctorWar",
          summary: "The owner's war decks of this week or last, and what to change in them",
          description: "Needs a Cloudflare Access token.",
          responses: {
            "200": { description: "The War decks tab", content: json(war) },
            ...forbidden,
          },
        },
      },
      "/api/deck-doctor/decks/{deck}": {
        get: {
          operationId: "getDeckDoctorDeck",
          summary: "The deck doctor for one deck",
          description:
            "Needs a Cloudflare Access token. A deck is its 8 card IDs in ascending order, joined by -, each with e or h in an Evolution or Hero slot.",
          parameters: [{ name: "deck", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            "200": { description: "One deck", content: json(deckView) },
            ...forbidden,
            "404": { description: "The owner has not played this deck" },
          },
        },
      },
      "/api/deck-doctor/battles": {
        get: {
          operationId: "getDeckDoctorBattles",
          summary: "The battles behind a claim, newest first, 25 to a page",
          description:
            "Needs a Cloudflare Access token. Claims are listed in specs/006-deck-doctor-v2/contracts/deck-doctor-api.md.",
          parameters: [
            query("claim", "string", true),
            query("deck", "string"),
            query("mode", "string"),
            query("page", "integer"),
          ],
          responses: {
            "200": { description: "One page of battles", content: json(evidence) },
            "400": { description: "No such claim, deck, mode or page" },
            ...forbidden,
          },
        },
      },
    },
  };
}
