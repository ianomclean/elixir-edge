import { describe, expect, it, vi } from "vitest";
import { envelopeUrl, monitoringRoutes } from "../../src/monitoring/tunnel";

type Send = (url: string, init: RequestInit) => Promise<Response>;
const DSN = "https://publickey@o1.ingest.sentry.io/42";
const EVENT = { message: "failed for #PQL00000", user: { ip_address: "203.0.113.9" } };
const ENVELOPE = [
  '{"dsn":"https://evil@attacker.example/1","event_id":"abc"}',
  '{"type":"session"}',
  '{"did":"someone"}',
  '{"type":"event","length":99}',
  JSON.stringify(EVENT),
].join("\n");

function post(body: string, env: { SENTRY_DSN?: string }, status = 200) {
  const send = vi.fn<Send>(() => Promise.resolve(new Response(null, { status })));
  const res = monitoringRoutes(send).request("/tunnel", { method: "POST", body }, env);
  return { res, send };
}

describe("envelopeUrl", () => {
  it("builds the endpoint only from an https DSN with a key and numeric project", () => {
    expect(envelopeUrl(DSN)).toBe("https://o1.ingest.sentry.io/api/42/envelope/");
    for (const bad of ["http://k@h/1", "https://h/1", "https://k@h/abc", "not a url"]) {
      expect(envelopeUrl(bad)).toBeNull();
    }
  });
});

describe("monitoring routes", () => {
  it("tells the browser whether Sentry is on, never the DSN", async () => {
    const app = monitoringRoutes();
    expect(await (await app.request("/config", {}, {})).json()).toEqual({ enabled: false });
    const on = await (await app.request("/config", {}, { SENTRY_DSN: DSN })).text();
    expect(JSON.parse(on)).toEqual({ enabled: true });
    expect(on).not.toContain("publickey");
  });

  it("sends nothing without SENTRY_DSN", async () => {
    const { res, send } = post(ENVELOPE, {});
    expect((await res).status).toBe(404);
    expect(send).not.toHaveBeenCalled();
  });

  it("forwards only scrubbed error events, to this project, with the Worker's DSN", async () => {
    const { res, send } = post(ENVELOPE, { SENTRY_DSN: DSN });
    expect((await res).status).toBe(200);
    const [url, init] = send.mock.calls[0] ?? [];
    expect(url).toBe("https://o1.ingest.sentry.io/api/42/envelope/");
    const lines = (typeof init?.body === "string" ? init.body : "").split("\n");
    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
      { dsn: DSN, event_id: "abc" },
      { type: "event" },
      { message: "failed for #[tag]" },
    ]);
  });

  it("rejects malformed or oversized envelopes, skips ones without errors, reports Sentry failures", async () => {
    for (const body of ["not json", "[1]", '{}\n{"type":"event"}\nnot json']) {
      expect((await post(body, { SENTRY_DSN: DSN }).res).status).toBe(400);
    }
    expect((await post(`{}\n${"x".repeat(1_000_001)}`, { SENTRY_DSN: DSN }).res).status).toBe(413);
    const sessionOnly = post('{}\n{"type":"session"}\n{}', { SENTRY_DSN: DSN });
    expect((await sessionOnly.res).status).toBe(204);
    expect(sessionOnly.send).not.toHaveBeenCalled();
    expect((await post(ENVELOPE, { SENTRY_DSN: DSN }, 500).res).status).toBe(502);
  });
});
