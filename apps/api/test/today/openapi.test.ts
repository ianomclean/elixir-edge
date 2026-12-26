import { describe, expect, it } from "vitest";
import committed from "../../openapi.json";
import { openApiDocument } from "../../scripts/openapi-document";
import { DeckViewSchema, OverviewSchema } from "../../src/deck-doctor/contract";
import { TodaySchema } from "../../src/today/contract";

describe("apps/api/openapi.json", () => {
  it("matches the contract (run `pnpm --filter @elixir-edge/api openapi` after changing it)", () => {
    expect(committed).toEqual(
      openApiDocument({ today: TodaySchema, overview: OverviewSchema, deckView: DeckViewSchema }),
    );
  });

  it("describes GET /api/today behind Access, with every panel required", () => {
    const get = committed.paths["/api/today"].get;
    expect(Object.keys(get.responses)).toEqual(["200", "403"]);
    const schema = get.responses["200"].content["application/json"].schema;
    expect(schema.required).toEqual(Object.keys(TodaySchema.shape));
    expect(schema.additionalProperties).toBe(false);
  });

  it("describes the deck doctor routes behind Access (F4)", () => {
    const get = committed.paths["/api/deck-doctor"].get;
    expect(Object.keys(get.responses)).toEqual(["200", "403"]);
    const schema = get.responses["200"].content["application/json"].schema;
    expect(schema.required).toEqual(Object.keys(OverviewSchema.shape));
    const deck = committed.paths["/api/deck-doctor/decks/{deck}"].get;
    expect(Object.keys(deck.responses)).toEqual(["200", "403", "404"]);
  });
});
