import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import pkg from "../package.json";

describe("GET /api/health", () => {
  it("returns the version and an ok database status", async () => {
    const res = await exports.default.fetch("https://example.com/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ version: pkg.version, db: "ok" });
  });

  it("returns JSON 404 for unknown API routes", async () => {
    const res = await exports.default.fetch("https://example.com/api/nope");
    expect(res.status).toBe(404);
  });
});
