import { Hono } from "hono";
import type { Env } from "../env";
import { scrubEvent } from "./sentry";

type Send = (url: string, init: RequestInit) => Promise<Response>;

const DSN = /^https:\/\/[^@/\s]+@([^/\s]+)\/(\d+)$/;

/** Sentry's envelope endpoint for a DSN (https://key@host/project), or null if it isn't one. */
export function envelopeUrl(dsn: string): string | null {
  const match = DSN.exec(dsn);
  return match ? `https://${match[1] ?? ""}/api/${match[2] ?? ""}/envelope/` : null;
}

function parseObject(line: string | undefined): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(line ?? "");
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Keeps only error events, scrubbed here, with the Worker's DSN. Null if malformed. */
export function rewriteEnvelope(body: string, dsn: string): string | null {
  const lines = body.split("\n");
  const header = parseObject(lines[0]);
  if (!header) return null;
  const out = [JSON.stringify({ ...header, dsn })];
  for (let i = 1; i + 1 < lines.length; i += 2) {
    const item = parseObject(lines[i]);
    const payload = parseObject(lines[i + 1]);
    if (!item || !payload) return null;
    if (item.type !== "event") continue;
    out.push('{"type":"event"}', JSON.stringify(scrubEvent(payload)));
  }
  return out.join("\n");
}

/** The browser learns only whether Sentry is on. Its events reach Sentry from the Worker, never with the user's IP. */
export function monitoringRoutes(send: Send = (url, init) => fetch(url, init)) {
  return new Hono<{ Bindings: Env }>()
    .get("/config", (c) => c.json({ enabled: Boolean(c.env.SENTRY_DSN) }))
    .post("/tunnel", async (c) => {
      const dsn = c.env.SENTRY_DSN;
      const target = dsn ? envelopeUrl(dsn) : null;
      if (!dsn || !target) return c.body(null, 404);
      const body = await c.req.text();
      if (body.length > 1_000_000) return c.body(null, 413);
      const envelope = rewriteEnvelope(body, dsn);
      if (envelope === null) return c.body(null, 400);
      if (!envelope.includes("\n")) return c.body(null, 204); // no error events left
      try {
        const headers = { "Content-Type": "application/x-sentry-envelope" };
        const res = await send(target, { method: "POST", body: envelope, headers });
        return c.body(null, res.ok ? 200 : 502);
      } catch {
        return c.body(null, 502);
      }
    });
}
