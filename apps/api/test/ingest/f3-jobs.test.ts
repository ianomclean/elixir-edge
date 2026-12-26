import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import cardsText from "../fixtures/cards.json?raw";
import rankingsText from "../fixtures/clanrankings.json?raw";
import { blogPage, post } from "../support/blog";
import { CLAN_TAG } from "../support/f2";
import { clearTodayTables } from "../support/f3";
import { deliver, HC_HOST, mockNetwork, SENTRY_DSN, sentrySettled } from "../support/queue";
import { API_KEY, captureLogs, clearSyncTables, syncEnv } from "../support/sync";

// The queue consumer runs each F3 job inside its own health check (FR-019, SC-008).
const HC = {
  HC_CLAN_SYNC_URL: `${HC_HOST}/clan`,
  HC_CLAN_RANKING_SYNC_URL: `${HC_HOST}/ranking`,
  HC_CARD_LIST_SYNC_URL: `${HC_HOST}/cards`,
  HC_NEWS_SYNC_URL: `${HC_HOST}/news`,
};
const jobEnv = () => syncEnv({ CR_API_MODE: "live", CR_CLAN_TAG: CLAN_TAG, SENTRY_DSN, ...HC });
const scheduledTime = "2026-12-10T05:15:00.000Z";

let logs: ReturnType<typeof captureLogs>;
beforeEach(async () => {
  await clearSyncTables();
  await clearTodayTables();
  logs = captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const API_JOBS = [
  {
    kind: "clan-ranking-sync",
    body: rankingsText,
    path: "/v1/locations/57000248/rankings/clans?limit=1000",
    check: HC.HC_CLAN_RANKING_SYNC_URL,
  },
  { kind: "card-list-sync", body: cardsText, path: "/v1/cards", check: HC.HC_CARD_LIST_SYNC_URL },
];

describe.each(API_JOBS)("queue(): $kind", ({ kind, body, path, check }) => {
  it("runs the job, pings its own check and acks (FR-019)", async () => {
    const seen = mockNetwork({ api: () => new Response(body) });
    const result = await deliver({ kind, scheduledTime }, jobEnv());
    expect(result.explicitAcks).toEqual(["m1"]);
    expect(seen.api).toEqual([path]);
    expect(seen.pings).toEqual([check]);
    await sentrySettled(seen, 0);
    expect(seen.sentryEvents).toEqual([]);
  });

  it("on failure pings /fail of its own check and reports one scrubbed event (SC-008)", async () => {
    const seen = mockNetwork({ api: () => new Response("Test Clan 01", { status: 503 }) });
    const result = await deliver({ kind, scheduledTime }, jobEnv());
    expect(result.explicitAcks).toEqual(["m1"]);
    expect(seen.pings).toEqual([`${check}/fail`]);
    await sentrySettled(seen, 1);
    const event = seen.sentryEvents.join("\n");
    expect(event).toContain("SyncError");
    expect(event).not.toMatch(/Test Clan|PQL|hc-ping/);
    expect(event).not.toContain(API_KEY);
  });

  it("rejects a message with extra fields as unknown", async () => {
    const seen = mockNetwork({ api: () => new Response(body) });
    await deliver({ kind, scheduledTime, tags: ["#PQL00028"] }, jobEnv());
    expect(seen.api).toEqual([]);
    expect(logs.events()).toContainEqual(
      expect.objectContaining({ event: "queue.unknown_message" }),
    );
  });
});

describe("queue(): news-sync", () => {
  const body = { kind: "news-sync", scheduledTime };

  it("reads the blog once and pings its own check when a headline was read (FR-019)", async () => {
    const seen = mockNetwork({ blog: () => new Response(blogPage([post("2026-12-01")])) });
    const result = await deliver(body, jobEnv());
    expect(result.explicitAcks).toEqual(["m1"]);
    expect(seen.blog).toHaveLength(1);
    expect(seen.api).toEqual([]);
    expect(seen.pings).toEqual([HC.HC_NEWS_SYNC_URL]);
  });

  it.each([
    ["a changed layout", () => new Response("<html></html>")],
    ["an error page", () => new Response("secret page", { status: 503 })],
  ])("US5 AS2: with %s pings nothing and reports the failure (SC-008)", async (_name, blog) => {
    const seen = mockNetwork({ blog });
    const result = await deliver(body, jobEnv());
    expect(result.explicitAcks).toEqual(["m1"]);
    expect(seen.pings).toEqual([]);
    await sentrySettled(seen, 1);
    expect(seen.sentryEvents.join("\n")).toContain("SyncError");
    expect(seen.sentryEvents.join("\n")).not.toMatch(/secret|supercell|hc-ping/);
  });
});
