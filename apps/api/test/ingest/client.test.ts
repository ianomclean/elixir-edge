import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createGameApiClient,
  encodeTag,
  GameApiError,
  GameApiValidationError,
  InvalidTagError,
  normaliseTag,
  type GameApiClientOptions,
} from "../../src/ingest/client";
import battlelog from "../fixtures/battlelog.json";
import cards from "../fixtures/cards.json";
import clan from "../fixtures/clan.json";
import currentRiverRace from "../fixtures/currentriverrace.json";
import pathOfLegendPlayers from "../fixtures/pathoflegend-players.json";
import player from "../fixtures/player.json";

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

  it("honours a longer Retry-After header", async () => {
    const { client, calls } = harness([json({}, 429, { "Retry-After": "5" }), json(cards)]);
    await settle(client.getCards());
    expect(gaps(calls)).toEqual([5000]);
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
