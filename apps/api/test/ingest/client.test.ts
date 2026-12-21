import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createGameApiClient,
  encodeTag,
  GameApiError,
  GameApiResponseTooLargeError,
  GameApiRetryAfterTooLongError,
  GameApiTimeoutError,
  GameApiValidationError,
  InvalidTagError,
  MAX_RESPONSE_BYTES,
  normaliseTag,
  type GameApiClientOptions,
} from "../../src/ingest/client";
import invalidLogText from "../fixtures/battlelog-invalid.json?raw";
import battlelog from "../fixtures/battlelog.json";
import battlelogText from "../fixtures/battlelog.json?raw";
import cards from "../fixtures/cards.json";
import clan from "../fixtures/clan.json";
import clanText from "../fixtures/clan.json?raw";
import currentRiverRace from "../fixtures/currentriverrace.json";
import currentRiverRaceText from "../fixtures/currentriverrace.json?raw";
import trainingRaceText from "../fixtures/currentriverrace-training.json?raw";
import membersText from "../fixtures/members.json?raw";
import raceLogText from "../fixtures/riverracelog.json?raw";
import pathOfLegendPlayers from "../fixtures/pathoflegend-players.json";
import player from "../fixtures/player.json";
import playerText from "../fixtures/player.json?raw";

const BASE = "https://proxy.example.test/v1";

interface Call {
  url: string;
  auth: string | null;
  at: number;
}

/**
 * A fake fetch: responses are served in order and each call records the (fake) time it was made.
 * The client uses its real Date.now and setTimeout, driven by Vitest's fake timers.
 */
function harness(responses: Response[], overrides: Partial<GameApiClientOptions> = {}) {
  const calls: Call[] = [];
  const client = createGameApiClient({
    baseUrl: `${BASE}/`,
    apiKey: "test-key",
    fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      const url = input instanceof Request ? input.url : input.toString();
      calls.push({ url, auth: headers.get("Authorization"), at: Date.now() });
      const next = responses.shift();
      if (!next) throw new Error("unexpected request");
      return Promise.resolve(next);
    },
    ...overrides,
  });
  return { client, calls };
}

/** Runs a client call to completion, firing any timers it sets. */
async function settle(promise: Promise<unknown>): Promise<unknown> {
  const outcome = promise.then(
    (value) => value,
    (error: unknown) => error,
  );
  await vi.runAllTimersAsync();
  return outcome;
}

const gaps = (calls: Call[]) => calls.slice(1).map((c, i) => c.at - (calls[i]?.at ?? 0));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

describe("normaliseTag", () => {
  it.each([
    ["#2ygq8l", "#2YGQ8L"],
    ["  2ygq8l ", "#2YGQ8L"],
    ["#P0Q", "#P0Q"],
    ["#POQ", "#P0Q"],
    ["poq", "#P0Q"],
  ])("normalises %j to %j", (raw, expected) => {
    expect(normaliseTag(raw)).toBe(expected);
  });

  it.each(["", "#", "#ABC", "#2YG 8L", "##2YG"])("rejects %j", (raw) => {
    expect(() => normaliseTag(raw)).toThrow(InvalidTagError);
  });

  it("never carries the tag in its message or any field, so it can't reach logs or Sentry", () => {
    const raw = "#PQL-Test Player 001";
    const err = (() => {
      try {
        normaliseTag(raw);
      } catch (e) {
        return e;
      }
      throw new Error("expected InvalidTagError");
    })();
    expect(err).toBeInstanceOf(InvalidTagError);
    expect((err as Error).message).toBe("Invalid tag");
    const everything = [
      String(err),
      JSON.stringify(err),
      ...Object.values(err as object).map(String),
      ...Object.getOwnPropertyNames(err).map((k) => String((err as Record<string, unknown>)[k])),
    ].join(" ");
    expect(everything).not.toContain("PQL");
    expect(everything).not.toContain("Test Player");
  });

  it("URL-encodes the hash", () => {
    expect(encodeTag("poq")).toBe("%23P0Q");
  });
});

describe("createGameApiClient: endpoints and validation", () => {
  it("fetches and validates a player, sending the key as a bearer token", async () => {
    const { client, calls } = harness([json(player)]);
    const result = await client.getPlayer("pql0000o");
    expect(calls[0]?.url).toBe(`${BASE}/players/%23PQL00000`);
    expect(calls[0]?.auth).toBe("Bearer test-key");
    expect(result.tag).toBe(player.tag);
    expect(result.currentDeck).toHaveLength(8);
  });

  it("fetches and validates a battle log", async () => {
    const { client, calls } = harness([json(battlelog)]);
    const result = await client.getBattleLog("#PQL00000");
    expect(calls[0]?.url).toBe(`${BASE}/players/%23PQL00000/battlelog`);
    expect(result).toHaveLength(battlelog.length);
    expect(result[0]?.team[0]?.cards.length).toBeGreaterThan(0);
  });

  it("fetches and validates a clan", async () => {
    const { client, calls } = harness([json(clan)]);
    const result = await client.getClan(clan.tag);
    expect(calls[0]?.url).toBe(`${BASE}/clans/${encodeURIComponent(clan.tag)}`);
    expect(result.memberList).toHaveLength(clan.memberList.length);
  });

  it("fetches and validates the current river race", async () => {
    const { client, calls } = harness([json(currentRiverRace)]);
    const result = await client.getCurrentRiverRace(clan.tag);
    expect(calls[0]?.url).toBe(`${BASE}/clans/${encodeURIComponent(clan.tag)}/currentriverrace`);
    expect(result.clans.length).toBeGreaterThan(0);
  });

  it("fetches and validates the card list", async () => {
    const { client, calls } = harness([json(cards)]);
    const result = await client.getCards();
    expect(calls[0]?.url).toBe(`${BASE}/cards`);
    expect(result.items).toHaveLength(cards.items.length);
  });

  it("fetches and validates Path of Legends rankings", async () => {
    const { client, calls } = harness([json(pathOfLegendPlayers)]);
    const result = await client.getPathOfLegendPlayers(57000248, 5);
    expect(calls[0]?.url).toBe(`${BASE}/locations/57000248/pathoflegend/players?limit=5`);
    expect(result.items[0]?.rank).toBe(1);
  });

  it("rejects a response that doesn't match the schema", async () => {
    const { client } = harness([json({ ...player, trophies: "lots" })]);
    await expect(client.getPlayer("#PQL00000")).rejects.toBeInstanceOf(GameApiValidationError);
  });

  it("rejects a response that doesn't match the schema with path and code only", async () => {
    const { client } = harness([json({ ...player, trophies: "lots" })]);
    const err = await client.getPlayer("#PQL00000").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GameApiValidationError);
    expect((err as GameApiValidationError).issues).toEqual([
      { path: ["trophies"], code: "invalid_type" },
    ]);
  });

  it.each([
    ["an HTML page", "<html><body>Test Player 001 #PQL00000</body></html>"],
    ["a truncated body", '{"tag":"#PQL00000","name":"Test Player 001","trophies":'],
    ["plain text", "Test Player 001 is not available"],
  ])("never quotes a non-JSON 2xx body (%s) in the error", async (_case, body) => {
    const { client } = harness([new Response(body, { status: 200 })]);
    const err = await client.getPlayer("#PQL00000").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GameApiValidationError);
    expect((err as GameApiValidationError).issues).toEqual([{ path: [], code: "invalid_json" }]);
    const e = err as Error;
    const everything = [e.message, String(e), e.stack ?? "", JSON.stringify(e)].join("\n");
    expect(everything).not.toContain("Test Player");
    expect(everything).not.toContain("#PQL00000");
    expect(everything).not.toContain(body.slice(0, 10));
  });

  it("throws GameApiError on a non-429 error without retrying", async () => {
    const { client, calls } = harness([json({ reason: "notFound" }, 404)]);
    const err = await client.getPlayer("#PQL00000").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GameApiError);
    expect((err as GameApiError).status).toBe(404);
    expect(String(err)).not.toContain("test-key");
    expect(calls).toHaveLength(1);
  });

  it("rejects an invalid tag before making a request", async () => {
    const { client, calls } = harness([]);
    await expect(client.getPlayer("#NOT-A-TAG")).rejects.toBeInstanceOf(InvalidTagError);
    expect(calls).toHaveLength(0);
  });
});

describe("createGameApiClient: rate limiting", () => {
  it("spaces requests at least 250 ms apart, so under 5 per second", async () => {
    const { client, calls } = harness(Array.from({ length: 6 }, () => json(cards)));
    await settle(Promise.all(Array.from({ length: 6 }, () => client.getCards())));
    expect(calls).toHaveLength(6);
    expect(gaps(calls).every((g) => g >= 250)).toBe(true);
    const first = calls[0]?.at ?? 0;
    expect(calls.filter((c) => c.at < first + 1000)).toHaveLength(4);
  });

  it("backs off exponentially on 429 and then succeeds", async () => {
    const { client, calls } = harness([json({}, 429), json({}, 429), json(cards)]);
    const result = await settle(client.getCards());
    expect(result).toMatchObject({ items: cards.items });
    expect(gaps(calls)).toEqual([1000, 2000]);
  });

  it("cancels a 429 body before retrying, so its connection is released", async () => {
    let cancelled = false;
    const body = new ReadableStream({
      cancel: () => {
        cancelled = true;
      },
    });
    const { client } = harness([new Response(body, { status: 429 }), json(cards)]);
    await settle(client.getCards());
    expect(cancelled).toBe(true);
  });

  it("honours a longer Retry-After header", async () => {
    const { client, calls } = harness([json({}, 429, { "Retry-After": "5" }), json(cards)]);
    await settle(client.getCards());
    expect(gaps(calls)).toEqual([5000]);
  });

  it("waits a Retry-After of exactly 60 s, the cap (U2)", async () => {
    const { client, calls } = harness([json({}, 429, { "Retry-After": "60" }), json(cards)]);
    await settle(client.getCards());
    expect(gaps(calls)).toEqual([60_000]);
  });

  it("fails at once, without waiting, when Retry-After asks for more than 60 s (U2)", async () => {
    const { client, calls } = harness([json({}, 429, { "Retry-After": "61" }), json(cards)]);
    const outcome = client.getCards().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(0);
    const err = await outcome;
    expect(err).toBeInstanceOf(GameApiRetryAfterTooLongError);
    expect(err).toBeInstanceOf(GameApiError);
    expect((err as GameApiRetryAfterTooLongError).status).toBe(429);
    expect((err as GameApiRetryAfterTooLongError).retryAfterMs).toBe(61_000);
    expect((err as Error).message).not.toContain("test-key");
    expect(calls).toHaveLength(1);
  });

  it("applies the same cap to a Retry-After given as an HTTP date (U2)", async () => {
    const later = new Date(Date.now() + 2 * 60 * 60 * 1000).toUTCString();
    const { client, calls } = harness([json({}, 429, { "Retry-After": later }), json(cards)]);
    const err = await settle(client.getCards());
    expect(err).toBeInstanceOf(GameApiRetryAfterTooLongError);
    expect(calls).toHaveLength(1);
  });

  it("waits until a near HTTP-date Retry-After", async () => {
    const soon = new Date(Date.now() + 30_000).toUTCString();
    const { client, calls } = harness([json({}, 429, { "Retry-After": soon }), json(cards)]);
    await settle(client.getCards());
    const [gap] = gaps(calls);
    expect(gap).toBeGreaterThanOrEqual(29_000);
    expect(gap).toBeLessThanOrEqual(30_000);
  });

  it("gives up after the maximum retries", async () => {
    const { client, calls } = harness(
      Array.from({ length: 3 }, () => json({}, 429)),
      { maxRetries: 2 },
    );
    const err = await settle(client.getCards());
    expect(err).toBeInstanceOf(GameApiError);
    expect((err as GameApiError).status).toBe(429);
    expect(calls).toHaveLength(3);
  });
});

const text = (body: string, status = 200) =>
  new Response(body, { status, headers: { "Content-Type": "application/json" } });

describe("fetchBattleLog / fetchPlayer: validated data plus the exact raw body", () => {
  const fixedNow = { now: () => new Date("2026-12-10T12:00:00.000Z") };

  it("returns ok with the parsed battle log, the exact response text and the fetch time", async () => {
    const { client, calls } = harness([text(battlelogText)], fixedNow);
    const result = await client.fetchBattleLog("#pql0000o");
    expect(calls[0]?.url).toBe(`${BASE}/players/%23PQL00000/battlelog`);
    expect(result.ok).toBe(true);
    expect(result.raw).toBe(battlelogText);
    expect(result.fetchedAt).toBe("2026-12-10T12:00:00.000Z");
    if (!result.ok) throw new Error("expected ok");
    expect(result.data).toHaveLength(battlelog.length);
  });

  it("keeps the fields battle sync needs (research.md R9)", async () => {
    const { client } = harness([text(battlelogText), text(playerText)], { minIntervalMs: 0 });
    const log = await client.fetchBattleLog("#PQL00000");
    const profile = await client.fetchPlayer("#PQL00000");
    if (!log.ok || !profile.ok) throw new Error("expected ok");
    const ladder = log.data.find((b) => b.type === "trail");
    expect(ladder?.team[0]?.startingTrophies).toBe(14092);
    expect(ladder?.opponent[0]?.trophyChange).toBe(-30);
    expect(log.data[0]?.team[0]?.cards[0]?.evolutionLevel).toBe(1);
    expect(log.data.find((b) => b.type === "boatBattle")?.boatBattleWon).toBe(false);
    expect(profile.data.currentPathOfLegendSeasonResult).toEqual({
      leagueNumber: 1,
      trophies: 0,
      rank: null,
    });
  });

  it("returns ok: false with issues reduced to path and code for an invalid body", async () => {
    const { client } = harness([text(invalidLogText)]);
    const result = await client.fetchBattleLog("#PQL00000");
    expect(result.ok).toBe(false);
    expect(result.raw).toBe(invalidLogText);
    if (result.ok) throw new Error("expected a validation failure");
    expect(result.issues).toEqual([{ path: [2, "battleTime"], code: "invalid_type" }]);
    for (const issue of result.issues) expect(Object.keys(issue).sort()).toEqual(["code", "path"]);
  });

  it("treats a body that isn't JSON as a validation failure", async () => {
    const { client } = harness([text("<html>Test Player 001</html>")]);
    const result = await client.fetchPlayer("#PQL00000");
    expect(result).toMatchObject({ ok: false, issues: [{ path: [], code: "invalid_json" }] });
  });

  it("validates a player profile", async () => {
    const { client, calls } = harness([text(playerText)]);
    const result = await client.fetchPlayer("#PQL00000");
    expect(calls[0]?.url).toBe(`${BASE}/players/%23PQL00000`);
    expect(result).toMatchObject({ ok: true, raw: playerText });
  });

  it("throws GameApiError on HTTP errors, never carrying the body", async () => {
    const { client } = harness([text('{"reason":"Test Player 001"}', 403)]);
    const err = await client.fetchBattleLog("#PQL00000").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GameApiError);
    expect((err as GameApiError).status).toBe(403);
    expect(JSON.stringify(err) + String(err)).not.toContain("Test Player");
    expect(Object.values(err as object).join(" ")).not.toContain("Test Player");
  });

  it("still backs off on 429 and spaces requests at least 250 ms apart", async () => {
    // The profile request (at 250 ms) goes out before the battle log's retry (at 1000 ms).
    const { client, calls } = harness([json({}, 429), text(playerText), text(battlelogText)]);
    const results = await settle(
      Promise.all([client.fetchBattleLog("#PQL00000"), client.fetchPlayer("#PQL00000")]),
    );
    expect(results).toMatchObject([{ ok: true }, { ok: true }]);
    expect(calls).toHaveLength(3);
    expect(gaps(calls).every((g) => g >= 250)).toBe(true);
  });

  it("gives up after the maximum 429 retries", async () => {
    const { client } = harness([json({}, 429), json({}, 429)], { maxRetries: 1 });
    const err = await settle(client.fetchBattleLog("#PQL00000"));
    expect(err).toBeInstanceOf(GameApiError);
    expect((err as GameApiError).status).toBe(429);
  });
});

describe("F2 fetches: clan, members, river race and race log with their raw bodies", () => {
  const fixedNow = { now: () => new Date("2026-12-10T12:00:00.000Z"), minIntervalMs: 0 };

  it.each([
    ["fetchClan", clanText, "/clans/%23PQL00002"],
    ["fetchClanMembers", membersText, "/clans/%23PQL00002/members"],
    ["fetchCurrentRiverRace", currentRiverRaceText, "/clans/%23PQL00002/currentriverrace"],
    ["fetchRiverRaceLog", raceLogText, "/clans/%23PQL00002/riverracelog"],
  ] as const)(
    "%s returns ok with the exact raw text and the encoded clan tag",
    async (method, body, path) => {
      const { client, calls } = harness([text(body)], fixedNow);
      const result = await client[method]("#pql00002");
      expect(calls[0]?.url).toBe(`${BASE}${path}`);
      expect(result).toMatchObject({ ok: true, raw: body, fetchedAt: "2026-12-10T12:00:00.000Z" });
    },
  );

  it("keeps the fields F2 needs (research.md R8, R9)", async () => {
    const { client } = harness([text(trainingRaceText), text(raceLogText), text(membersText)], {
      minIntervalMs: 0,
    });
    const race = await client.fetchCurrentRiverRace("#PQL00002");
    const log = await client.fetchRiverRaceLog("#PQL00002");
    const members = await client.fetchClanMembers("#PQL00002");
    if (!race.ok || !log.ok || !members.ok) throw new Error("expected ok");
    expect(race.data.periodType).toBe("training");
    expect(race.data.periodIndex).toBe(7);
    expect(race.data.clan.participants[0]?.decksUsedToday).toBe(1);
    expect(race.data.clans[0]?.finishTime).toBe("20261209T103000.000Z");
    expect(log.data.items[0]).toMatchObject({ seasonId: 130, sectionIndex: 1 });
    expect(log.data.items[0]?.standings[0]).toMatchObject({ rank: 1, trophyChange: 10 });
    expect(members.data.items.map((m) => m.tag)).toContain("#PQL00000");
  });

  it("returns ok: false with path and code only for a member without lastSeen", async () => {
    const body = JSON.stringify({ items: [{ ...clan.memberList[0], lastSeen: undefined }] });
    const { client } = harness([text(body)]);
    const result = await client.fetchClanMembers("#PQL00002");
    if (result.ok) throw new Error("expected a validation failure");
    expect(result.issues).toEqual([{ path: ["items", 0, "lastSeen"], code: "invalid_type" }]);
  });

  it("throws GameApiError on a 404 for the current race, never carrying the body", async () => {
    const { client } = harness([text('{"reason":"notFound"}', 404)]);
    const err = await client.fetchCurrentRiverRace("#PQL00002").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GameApiError);
    expect((err as GameApiError).status).toBe(404);
  });
});

describe("createGameApiClient: response size cap (U3)", () => {
  const LIMIT = 1_048_576;

  it("reads a body of exactly 1 MB", async () => {
    expect(MAX_RESPONSE_BYTES).toBe(LIMIT);
    const { client } = harness([text("x".repeat(LIMIT))]);
    const result = await settle(client.fetchBattleLog("#PQL00000"));
    expect(result).toMatchObject({ ok: false });
    expect((result as { raw: string }).raw).toHaveLength(LIMIT);
  });

  it("refuses a body over 1 MB with the path and limit only, never the body", async () => {
    const { client } = harness([text("x".repeat(LIMIT + 1))]);
    const err = await settle(client.fetchBattleLog("#PQL00000"));
    expect(err).toBeInstanceOf(GameApiResponseTooLargeError);
    expect(err).toMatchObject({ path: "/players/%23PQL00000/battlelog", limitBytes: LIMIT });
    expect((err as Error).message).not.toContain("xxxx");
    expect(JSON.stringify(err)).not.toContain("xxxx");
  });

  it("counts UTF-8 bytes, not characters", async () => {
    const { client } = harness([text("é".repeat(LIMIT / 2 + 1))]);
    expect(await settle(client.getCards())).toBeInstanceOf(GameApiResponseTooLargeError);
  });

  it("stops reading an endless body once it passes the cap, and cancels it", async () => {
    let cancelled = false;
    let sent = 0;
    const chunk = new Uint8Array(64 * 1024).fill(0x78);
    const body = new ReadableStream<Uint8Array>({
      pull: (controller) => {
        sent += chunk.byteLength;
        controller.enqueue(chunk);
      },
      cancel: () => {
        cancelled = true;
      },
    });
    const { client } = harness([new Response(body, { status: 200 })]);
    expect(await settle(client.fetchBattleLog("#PQL00000"))).toBeInstanceOf(
      GameApiResponseTooLargeError,
    );
    expect(cancelled).toBe(true);
    expect(sent).toBeLessThan(LIMIT + 4 * chunk.byteLength);
  });

  it("refuses at once when Content-Length already says it is over 1 MB, cancelling the body", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      cancel: () => {
        cancelled = true;
      },
    });
    const res = new Response(body, { headers: { "Content-Length": String(LIMIT + 1) } });
    const { client } = harness([res]);
    expect(await settle(client.getCards())).toBeInstanceOf(GameApiResponseTooLargeError);
    expect(cancelled).toBe(true);
  });
});

describe("createGameApiClient: request timeout (#64)", () => {
  /** A fetch that records its signal and never resolves, unless aborted. */
  function hangingFetch() {
    const signals: (AbortSignal | undefined)[] = [];
    const fetch = (_input: RequestInfo | URL, init?: RequestInit) => {
      signals.push(init?.signal ?? undefined);
      return new Promise<Response>(() => undefined);
    };
    return { fetch, signals };
  }

  it("rejects a request that never answers after 10 s by default, and aborts it", async () => {
    const { fetch, signals } = hangingFetch();
    const client = createGameApiClient({ baseUrl: BASE, apiKey: "test-key", fetch });
    const outcome = client.fetchBattleLog("#PQL00000").catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(signals[0]?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const err = await outcome;
    expect(err).toBeInstanceOf(GameApiTimeoutError);
    expect((err as GameApiTimeoutError).path).toBe("/players/%23PQL00000/battlelog");
    expect(signals[0]?.aborted).toBe(true);
  });

  it("does not retry a timed-out request: the next cron tick is the retry", async () => {
    const { fetch, signals } = hangingFetch();
    const client = createGameApiClient({
      baseUrl: BASE,
      apiKey: "test-key",
      fetch,
      timeoutMs: 500,
    });
    const err = await settle(client.getCards());
    expect(err).toBeInstanceOf(GameApiTimeoutError);
    expect(signals).toHaveLength(1);
  });

  it("times out a body that never finishes arriving", async () => {
    const stalled = new Response(new ReadableStream({ start: () => undefined }), { status: 200 });
    const { client } = harness([stalled], { timeoutMs: 500 });
    const err = await settle(client.fetchPlayer("#PQL00000"));
    expect(err).toBeInstanceOf(GameApiTimeoutError);
  });

  it("carries the path only: no body, URL query, base URL or key", async () => {
    const { fetch } = hangingFetch();
    const client = createGameApiClient({
      baseUrl: BASE,
      apiKey: "test-key",
      fetch,
      timeoutMs: 500,
    });
    const err = (await settle(client.getPathOfLegendPlayers(57000249, 5))) as GameApiTimeoutError;
    expect(err).toBeInstanceOf(GameApiTimeoutError);
    expect(err.path).toBe("/locations/57000249/pathoflegend/players");
    const everything = [
      err.message,
      String(err),
      JSON.stringify(err),
      ...Object.values(err as object).map(String),
    ].join("\n");
    for (const secret of ["test-key", "proxy.example.test", "limit=", "?"]) {
      expect(everything).not.toContain(secret);
    }
  });

  it("clears the timer when the answer arrives in time", async () => {
    const { client } = harness([json(cards)], { timeoutMs: 500 });
    await settle(client.getCards());
    expect(vi.getTimerCount()).toBe(0);
  });
});
