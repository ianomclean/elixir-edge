import { describe, expect, it } from "vitest";
import committed from "../../openapi.json";
import { openApiDocument } from "../../scripts/openapi-document";
import { TodaySchema } from "../../src/today/contract";

describe("apps/api/openapi.json", () => {
  it("matches the contract (run `pnpm --filter @elixir-edge/api openapi` after changing it)", () => {
    expect(committed).toEqual(openApiDocument(TodaySchema));
  });

  it("describes GET /api/today behind Access, with every panel required", () => {
    const get = committed.paths["/api/today"].get;
    expect(Object.keys(get.responses)).toEqual(["200", "403"]);
    const schema = get.responses["200"].content["application/json"].schema;
    expect(schema.required).toEqual(Object.keys(TodaySchema.shape));
    expect(schema.additionalProperties).toBe(false);
  });
});
