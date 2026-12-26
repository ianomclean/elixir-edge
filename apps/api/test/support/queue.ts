// Delivers one message to the Worker's queue handler with every outbound request answered here: the
// game API, the blog, Healthchecks and Sentry. Anything else fails the test.
import {
  createExecutionContext,
  createMessageBatch,
  getQueueResult,
  waitOnExecutionContext,
} from "cloudflare:test";
import { expect, vi } from "vitest";
import type { Env, JobMessage } from "../../src/env";
import worker from "../../src/index";

const handler: ExportedHandler<Env, JobMessage> = worker;
export const SENTRY_DSN = "https://publickey@o1.ingest.sentry.example.test/42";
export const HC_HOST = "https://hc-ping.example.test";

export interface Network {
  /** Requested game API paths, with their query. */
  api: string[];
  /** Requested blog URLs. */
  blog: string[];
  pings: string[];
  sentryEvents: string[];
}

/** Replaces the global fetch until `vi.restoreAllMocks()`. */
export function mockNetwork(replies: {
  api?: (path: string) => Response;
  blog?: (url: string) => Response;
}): Network {
  const seen: Network = { api: [], blog: [], pings: [], sentryEvents: [] };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.hostname === "proxy.royaleapi.dev" && replies.api) {
      const path = decodeURIComponent(url.pathname) + url.search;
      seen.api.push(path);
      return replies.api(path);
    }
    if (url.hostname.endsWith("supercell.com") && replies.blog) {
      seen.blog.push(url.href);
      return replies.blog(url.href);
    }
    if (url.origin === HC_HOST) {
      seen.pings.push(request.url);
      return new Response("OK");
    }
    if (url.hostname === "o1.ingest.sentry.example.test") {
      const body = await request.text();
      if (body.includes('"type":"event"')) seen.sentryEvents.push(body);
      return new Response("{}");
    }
    throw new Error(`Unexpected request to ${url.hostname}`);
  });
  return seen;
}

export async function deliver(body: unknown, env: Env) {
  const batch = createMessageBatch<JobMessage>("elixir-edge-jobs", [
    { id: "m1", timestamp: new Date(0), attempts: 1, body: body as JobMessage },
  ]);
  const ctx = createExecutionContext();
  await handler.queue?.(batch, env, ctx);
  await waitOnExecutionContext(ctx);
  return getQueueResult(batch, ctx);
}

/** Waits for the expected number of Sentry events, and a moment more for any extra one. */
export async function sentrySettled(seen: Network, expected: number): Promise<void> {
  if (expected > 0) {
    await vi.waitFor(() => {
      expect(seen.sentryEvents.length).toBeGreaterThanOrEqual(expected);
    });
  }
  await new Promise((resolve) => setTimeout(resolve, 200));
}
