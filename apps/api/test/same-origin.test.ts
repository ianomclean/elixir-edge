import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import worker from "../src/index";
import { rejectCrossSite } from "../src/same-origin";
import { HEADER, mintToken, mockAccessCerts } from "./support/access";

const ORIGIN = "https://elixir.example.test";

/** A tiny app with one state-changing route behind the shared check. */
function app() {
  const handler = vi.fn(() => undefined);
  const routes = new Hono()
    .use(rejectCrossSite)
    .get("/read", (c) => c.text("read"))
    .post("/write", (c) => {
      handler();
      return c.text("written");
    });
  return { routes, handler };
}

function send(method: string, path: string, headers: Record<string, string>) {
  const { routes, handler } = app();
  const res = routes.request(new Request(`${ORIGIN}${path}`, { method, headers }));
  return { res, handler };
}

let warn: MockInstance<typeof console.warn>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("rejectCrossSite (U4)", () => {
  it.each([
    ["Sec-Fetch-Site cross-site", { "Sec-Fetch-Site": "cross-site" }],
    // Every *.workers.dev Worker on the account is the same site, e.g. a preview's page.
    ["Sec-Fetch-Site same-site", { "Sec-Fetch-Site": "same-site" }],
    ["an Origin from another site", { Origin: "https://evil.example" }],
    ["an Origin on another port", { Origin: "https://elixir.example.test:8443" }],
    ["an Origin over http", { Origin: "http://elixir.example.test" }],
    ["an opaque Origin (null)", { Origin: "null" }],
    [
      "a same-origin Sec-Fetch-Site with a foreign Origin",
      { "Sec-Fetch-Site": "same-origin", Origin: "https://evil.example" },
    ],
    [
      "a matching Origin with a cross-site Sec-Fetch-Site",
      { "Sec-Fetch-Site": "cross-site", Origin: ORIGIN },
    ],
  ])("rejects a POST with %s, before the handler runs", async (_name, headers) => {
    const { res, handler } = send("POST", "/write", headers);
    const out = await res;
    expect(out.status).toBe(403);
    expect(await out.json()).toEqual({ error: "forbidden" });
    expect(handler).not.toHaveBeenCalled();
  });

  it.each(["PUT", "PATCH", "DELETE"])("checks %s too", async (method) => {
    const { routes } = app();
    routes.on(method, "/write", (c) => c.text("written"));
    const res = await routes.request(
      new Request(`${ORIGIN}/write`, { method, headers: { Origin: "https://evil.example" } }),
    );
    expect(res.status).toBe(403);
  });

  it.each([
    [
      "Sec-Fetch-Site same-origin and a matching Origin",
      { "Sec-Fetch-Site": "same-origin", Origin: ORIGIN },
    ],
    ["a matching Origin only (no Fetch Metadata)", { Origin: ORIGIN }],
    ["Sec-Fetch-Site none (typed by the user)", { "Sec-Fetch-Site": "none" }],
    ["neither header (a service token or curl)", {}],
  ])("lets a POST with %s through", async (_name, headers) => {
    const { res, handler } = send("POST", "/write", headers);
    expect((await res).status).toBe(200);
    expect(handler).toHaveBeenCalledOnce();
  });

  it("leaves safe methods alone, so cross-site links and images still load", async () => {
    const { res } = send("GET", "/read", {
      "Sec-Fetch-Site": "cross-site",
      Origin: "https://evil.example",
    });
    expect((await res).status).toBe(200);
  });

  it("logs the reason and path only, never the header values", async () => {
    await send("POST", "/write", { Origin: "https://evil.example" }).res;
    const line = String(warn.mock.calls[0]?.[0]);
    expect(JSON.parse(line)).toEqual({
      event: "cross_site.rejected",
      reason: "origin",
      path: "/write",
    });
    expect(line).not.toContain("evil");
  });
});

describe("POST /api/monitoring/tunnel through the Worker (U4)", () => {
  const DSN = "https://publickey@o1.ingest.sentry.io/42";
  const ENVELOPE = '{"event_id":"abc"}\n{"type":"event"}\n{"message":"boom"}';

  async function tunnel(headers: Record<string, string>) {
    const fetchSpy = mockAccessCerts();
    const request = new Request(`${ORIGIN}/api/monitoring/tunnel`, {
      method: "POST",
      body: ENVELOPE,
      headers: { [HEADER]: await mintToken(), ...headers },
    });
    const res = await worker.fetch(request, { ...env, SENTRY_DSN: DSN }, createExecutionContext());
    const toSentry = fetchSpy.mock.calls.filter(([input]) =>
      (input instanceof Request ? input.url : input.toString()).includes("sentry.io"),
    );
    return { res, toSentry };
  }

  it("rejects a signed-in user's browser POSTing from another site, sending nothing to Sentry", async () => {
    const { res, toSentry } = await tunnel({
      Origin: "https://evil.example",
      "Sec-Fetch-Site": "cross-site",
    });
    expect(res.status).toBe(403);
    expect(toSentry).toHaveLength(0);
  });

  it("forwards the app's own same-origin POST", async () => {
    const { res, toSentry } = await tunnel({ Origin: ORIGIN, "Sec-Fetch-Site": "same-origin" });
    expect(res.status).not.toBe(403);
    expect(toSentry).toHaveLength(1);
  });
});
