import { describe, expect, it } from "vitest";
import committed from "../../openapi.json";
import { openApiDocument } from "../../scripts/openapi-document";
import { EvidenceSchema, LadderSchema, WarSchema } from "../../src/deck-doctor/contract";
import { TodaySchema } from "../../src/today/contract";

describe("apps/api/openapi.json", () => {
  it("matches the contract (run `pnpm --filter @elixir-edge/api openapi` after changing it)", () => {
    expect(committed).toEqual(
      openApiDocument({
        today: TodaySchema,
        ladder: LadderSchema,
        war: WarSchema,
        evidence: EvidenceSchema,
      }),
    );
  });

  it("describes GET /api/today behind Access, with every panel required", () => {
    const get = committed.paths["/api/today"].get;
    expect(Object.keys(get.responses)).toEqual(["200", "403"]);
    const schema = get.responses["200"].content["application/json"].schema;
    expect(schema.required).toEqual(Object.keys(TodaySchema.shape));
    expect(schema.additionalProperties).toBe(false);
  });

  it("has the contract's routes only (specs/006-deck-doctor-v2 FR-012)", () => {
    expect(Object.keys(committed.paths)).toEqual([
      "/api/today",
      "/api/deck-doctor/ladder",
      "/api/deck-doctor/war",
      "/api/deck-doctor/battles",
    ]);
  });

  it("describes the deck doctor routes behind Access", () => {
    const ladder = committed.paths["/api/deck-doctor/ladder"].get;
    expect(Object.keys(ladder.responses)).toEqual(["200", "403"]);
    const war = committed.paths["/api/deck-doctor/war"].get;
    expect(Object.keys(war.responses)).toEqual(["200", "403"]);
    const battles = committed.paths["/api/deck-doctor/battles"].get;
    expect(Object.keys(battles.responses)).toEqual(["200", "400", "403"]);
  });
});
