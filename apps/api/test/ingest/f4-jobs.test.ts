import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JobMessage } from "../../src/env";
import globalText from "../fixtures/pathoflegend-global.json?raw";
import ukText from "../fixtures/pathoflegend-uk.json?raw";
import { deliver, HC_HOST, mockNetwork, SENTRY_DSN, sentrySettled } from "../support/queue";
import { API_KEY, captureLogs, clearSyncTables } from "../support/sync";
import {
  clearTopDecks,
  logOf,
  players,
  queueEnv,
  SAMPLED_AT,
  sampleRows,
} from "../support/top-decks";

// The queue consumer runs the top-deck jobs inside their one health check (FR-022, SC-008).
const CHECK = `${HC_HOST}/top-decks`;
const jobEnv = () => queueEnv({ CR_API_MODE: "live", SENTRY_DSN, HC_TOP_DECK_SAMPLE_URL: CHECK });
const start = { kind: "top-deck-sample", scheduledTime: SAMPLED_AT };
const batch = (tags: string[]) => ({
  kind: "top-deck-batch",
  scheduledTime: SAMPLED_AT,
  batch: 1,
  tags,
});
const finish = (count: number) => ({
  kind: "top-deck-finish",
  scheduledTime: SAMPLED_AT,
  batches: 1,
  players: count,
});

/** The game API: both rankings, and each player's own log. */
const answer = (path: string) => {
  if (path.includes("/locations/global/")) return new Response(globalText);
  if (path.includes("/locations/")) return new Response(ukText);
  return new Response(logOf(/\/players\/([^/]+)\//.exec(path)?.[1] ?? ""));
};

beforeEach(async () => {
  await clearSyncTables();
  await clearTopDecks();
  captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("queue(): the top-deck sample", () => {
  it("runs from start to finish with one success signal, at the end (FR-022)", async () => {
    const seen = mockNetwork({ api: answer });
    const { env, sent } = jobEnv();
    await deliver(start, env);
    expect(seen.api).toEqual([
      "/v1/locations/57000248/pathoflegend/players?limit=50",
      "/v1/locations/global/pathoflegend/players?limit=100",
    ]);
    expect(seen.pings).toEqual([]);
    const messages: JobMessage[] = sent.map((s) => s.message);
    expect(messages.map((m) => m.kind)).toEqual(["top-deck-batch", "top-deck-finish"]);
    for (const [i, message] of messages.entries()) {
      expect(seen.pings).toEqual([]);
      const result = await deliver(message, env);
      expect(result.explicitAcks, String(i)).toEqual(["m1"]);
    }
    expect(seen.pings).toEqual([CHECK]);
    expect((await sampleRows()).samples).toEqual([
      { sampled_at: SAMPLED_AT, batch: 0, players_read: 5 },
    ]);
    await sentrySettled(seen, 0);
    expect(seen.sentryEvents).toEqual([]);
  });

  it("pings /fail when a ranking can't be read, and reports one scrubbed event", async () => {
    const seen = mockNetwork({ api: () => new Response("Test Player 300", { status: 503 }) });
    const { env, sent } = jobEnv();
    const result = await deliver(start, env);
    expect(result.explicitAcks).toEqual(["m1"]);
    expect(sent).toEqual([]);
    expect(seen.pings).toEqual([`${CHECK}/fail`]);
    await sentrySettled(seen, 1);
    const event = seen.sentryEvents.join("\n");
    expect(event).toContain("SyncError");
    expect(event).not.toMatch(/Test Player|PQL|hc-ping/);
    expect(event).not.toContain(API_KEY);
  });

  it("reports a failed batch to Sentry without a signal of its own", async () => {
    const seen = mockNetwork({ api: () => new Response("Test Player 300", { status: 404 }) });
    await deliver(batch(players(2)), jobEnv().env);
    expect(seen.api).toHaveLength(2);
    expect(seen.pings).toEqual([]);
    await sentrySettled(seen, 1);
    expect(seen.sentryEvents).toHaveLength(1);
    expect(seen.sentryEvents.join("\n")).not.toMatch(/Test Player|PQL|hc-ping/);
  });

  it("pings /fail for an incomplete sample (FR-021)", async () => {
    const seen = mockNetwork({ api: answer });
    const { env } = jobEnv();
    await deliver(batch(players(8)), env);
    await deliver(finish(10), env);
    expect(seen.pings).toEqual([`${CHECK}/fail`]);
    await sentrySettled(seen, 1);
    expect(seen.sentryEvents.join("\n")).toContain("incomplete_sample");
  });
});
