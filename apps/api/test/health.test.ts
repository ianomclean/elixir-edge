import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pkg from "../package.json";
import { HEADER, mintToken, mockAccessCerts } from "./support/access";

beforeEach(() => {
  mockAccessCerts();
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function get(path: string) {
  return exports.default.fetch(`https://example.com${path}`, {
    headers: { [HEADER]: await mintToken() },
  });
}

describe("GET /api/health", () => {
  it("returns the version and an ok database status", async () => {
    const res = await get("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ version: pkg.version, db: "ok" });
  });

  it("returns JSON 404 for unknown API routes", async () => {
    const res = await get("/api/nope");
    expect(res.status).toBe(404);
  });
});
