import { createExecutionContext } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../src/index";
import type { Env } from "../../src/env";
import {
  HEADER,
  hs256Token,
  LOCAL_CERTS_URL,
  mintToken,
  mockAccessCerts,
  ROGUE_CERTS_URLS,
  ROGUE_LOCAL_CERTS_URL,
  unsignedToken,
} from "../support/access";

const URL_HEALTH = "https://elixir.example.test/api/health";
const LOCAL_ORIGINS = ["http://localhost:8787", "http://127.0.0.1:8787"];

/** Calls the worker with the real test env, optionally overriding bindings or vars. */
function call(path: string, token?: string, overrides: Partial<Env> = {}, origin = URL_HEALTH) {
  const headers = new Headers();
  if (token !== undefined) headers.set(HEADER, token);
  const request = new Request(new URL(path, origin), { headers });
  return worker.fetch(request, { ...env, ...overrides }, createExecutionContext());
}

beforeEach(() => {
  mockAccessCerts();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("Cloudflare Access: valid tokens", () => {
  it("lets a request with a valid token through", async () => {
    const res = await call("/api/health", await mintToken());
    expect(res.status).toBe(200);
  });

  it("accepts aud as a single string as well as an array", async () => {
    const res = await call("/api/health", await mintToken({ audience: env.ACCESS_AUD }));
    expect(res.status).toBe(200);
  });

  it.each(LOCAL_ORIGINS)(
    "accepts a dev token via the certs URL override on a local request to %s",
    async (origin) => {
      const override = { ACCESS_CERTS_URL: LOCAL_CERTS_URL };
      const res = await call("/api/health", await mintToken(), override, origin);
      expect(res.status).toBe(200);
    },
  );

  it("works through the deployed entry point too", async () => {
    const res = await exports.default.fetch(URL_HEALTH, {
      headers: { [HEADER]: await mintToken() },
    });
    expect(res.status).toBe(200);
  });
});

describe("Cloudflare Access: fails closed", () => {
  it.each(["/api/health", "/api/does-not-exist", "/", "/index.html", "/some/deep/link"])(
    "rejects %s without a token",
    async (path) => {
      const res = await call(path);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "forbidden" });
    },
  );

  const cases: [string, () => Promise<string> | string][] = [
    ["an empty header", () => ""],
    ["a malformed token", () => "not.a.jwt"],
    ["an unsigned (alg none) token", () => unsignedToken()],
    ["a token signed by an unknown key", () => mintToken({ signWith: "untrusted" })],
    ["a token with an unknown kid", () => mintToken({ kid: "someone-else" })],
    ["the wrong audience", () => mintToken({ audience: ["another-app"] })],
    ["the wrong issuer", () => mintToken({ issuer: "https://evil.cloudflareaccess.com" })],
    ["an expired token", () => mintToken({ expiresIn: Math.floor(Date.now() / 1000) - 120 })],
    ["a token with no exp claim", () => mintToken({ expiresIn: null })],
    ["an HS256 token keyed with the public key (alg confusion)", () => hs256Token()],
    ["a token not valid yet", () => mintToken({ notBefore: Math.floor(Date.now() / 1000) + 600 })],
    ["an oversized token", () => "a".repeat(16_385)],
  ];
  it.each(cases)("rejects %s", async (_label, makeToken) => {
    const res = await call("/api/health", await makeToken());
    expect(res.status).toBe(403);
  });

  it("does not run the route handler for a rejected request", async () => {
    const assets = vi.fn(() => Promise.resolve(new Response("secret page")));
    const res = await call("/", undefined, { ASSETS: { fetch: assets } as unknown as Fetcher });
    expect(res.status).toBe(403);
    expect(assets).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<Env>]>([
    ["the AUD is missing", { ACCESS_AUD: "" }],
    ["the team domain is missing", { ACCESS_TEAM_DOMAIN: "" }],
    ["the team domain is not an Access domain", { ACCESS_TEAM_DOMAIN: "example.com" }],
  ])("rejects a valid token when %s (misconfiguration fails closed)", async (_label, overrides) => {
    const res = await call("/api/health", await mintToken(), overrides);
    expect(res.status).toBe(403);
  });

  it.each([
    ["is HTTPS off localhost", "https://example.com/certs"],
    ["is plain HTTP off localhost", "http://example.com/certs"],
    ["is not a URL", "nope"],
  ])(
    "rejects a valid local request when the certs URL override %s (fails closed)",
    async (_label, certsUrl) => {
      const res = await call(
        "/api/health",
        await mintToken(),
        { ACCESS_CERTS_URL: certsUrl },
        LOCAL_ORIGINS[0],
      );
      expect(res.status).toBe(403);
    },
  );
});

describe("Cloudflare Access: ACCESS_CERTS_URL is ignored in production", () => {
  // The rogue certs URLs serve a key Access never issued. If the override were honoured, a token
  // signed with that key would be accepted. Locally it is (control); in production it must not be.
  it.each(ROGUE_CERTS_URLS)(
    "refuses a token signed by the key at %s on a production request",
    async (certsUrl) => {
      const certs = mockAccessCerts();
      const token = await mintToken({ signWith: "untrusted" });
      const res = await call("/api/health", token, { ACCESS_CERTS_URL: certsUrl });
      expect(res.status).toBe(403);
      const urls = certs.mock.calls.map(([input]) =>
        input instanceof Request ? input.url : input.toString(),
      );
      expect(urls).not.toContain(certsUrl);
    },
  );

  it("still accepts a genuine token on a production request when the override is set", async () => {
    const token = await mintToken();
    const res = await call("/api/health", token, { ACCESS_CERTS_URL: ROGUE_LOCAL_CERTS_URL });
    expect(res.status).toBe(200);
  });

  it.each(LOCAL_ORIGINS)(
    "control: the same local override is honoured on a local request to %s",
    async (origin) => {
      const token = await mintToken({ signWith: "untrusted" });
      const override = { ACCESS_CERTS_URL: ROGUE_LOCAL_CERTS_URL };
      const res = await call("/api/health", token, override, origin);
      expect(res.status).toBe(200);
    },
  );
});

describe("security headers", () => {
  const expected = {
    "content-security-policy":
      "default-src 'self'; base-uri 'none'; connect-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data: https://api-assets.clashroyale.com; manifest-src 'self'; object-src 'none'; script-src 'self'; style-src 'self'; worker-src 'self'; upgrade-insecure-requests",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-resource-policy": "same-origin",
    "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  };

  it("are set on an API response", async () => {
    const res = await call("/api/health", await mintToken());
    expect(Object.fromEntries(res.headers)).toMatchObject(expected);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("are set on a rejected request", async () => {
    const res = await call("/api/health");
    expect(Object.fromEntries(res.headers)).toMatchObject(expected);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("are set on static assets served through the worker", async () => {
    const html = new Response("<!doctype html><title>Elixir Edge</title>", {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
    const ASSETS = { fetch: () => Promise.resolve(html) } as unknown as Fetcher;
    const res = await call("/", await mintToken(), { ASSETS });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Elixir Edge");
    expect(Object.fromEntries(res.headers)).toMatchObject(expected);
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
  });
});
