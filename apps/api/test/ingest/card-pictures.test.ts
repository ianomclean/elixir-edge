import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { importBattleIdKey } from "../../src/battles/battle-id";
import { runCardListSync } from "../../src/ingest/card-list-sync";
import { replayRaw } from "../../src/ingest/replay";
import cardsText from "../fixtures/cards.json?raw";
import { OWNER_TAG, routeApi } from "../support/f2";
import { clearTodayTables } from "../support/f3";
import { deliver, HC_HOST, mockNetwork, SENTRY_DSN, sentrySettled } from "../support/queue";
import { API_KEY, captureLogs, clearSyncTables, syncEnv } from "../support/sync";

const message = { kind: "card-list-sync", scheduledTime: "2026-12-10T05:15:00.000Z" } as const;
const HOST = "https://api-assets.clashroyale.com";
const KNIGHT = 26000000;

const list = (iconUrls: unknown, name = "Knight") =>
  JSON.stringify({ items: [{ id: KNIGHT, name, rarity: "common", iconUrls }] });
const run = (body: string, at = "2026-12-10T05:15:02.000Z") => {
  const { api } = routeApi([[/\/cards$/, [body]]], () => new Date(at));
  return runCardListSync(syncEnv(), message, { api, now: () => new Date(at) });
};
const stored = async () =>
  (
    await env.DB.prepare(
      "SELECT id, name, picture, picture_evolution AS evolution, picture_hero AS hero FROM card ORDER BY id",
    ).all()
  ).results;

let logs: ReturnType<typeof captureLogs>;
beforeEach(async () => {
  await clearSyncTables();
  await clearTodayTables();
  logs = captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("storing picture addresses (FR-033)", () => {
  it("stores each card's three addresses, empty where the API gives none", async () => {
    await run(cardsText);
    const [knight, , goblins, , , minions] = await stored();
    expect(knight).toMatchObject({
      picture: expect.stringContaining(`${HOST}/cards/300/`) as string,
      evolution: expect.stringContaining(`${HOST}/cardevolutions/300/`) as string,
      hero: expect.stringContaining(`${HOST}/cardheroes/300/`) as string,
    });
    expect(goblins).toMatchObject({ evolution: null });
    expect(minions).toMatchObject({ evolution: null, hero: null });
  });

  it("updates an address that changes, appears or goes", async () => {
    await run(list({ medium: `${HOST}/a.png`, heroMedium: `${HOST}/h.png` }));
    const second = await run(list({ medium: `${HOST}/b.png`, evolutionMedium: `${HOST}/e.png` }));
    expect(second).toMatchObject({ cardsChanged: 1 });
    expect(await stored()).toEqual([
      {
        id: KNIGHT,
        name: "Knight",
        picture: `${HOST}/b.png`,
        evolution: `${HOST}/e.png`,
        hero: null,
      },
    ]);
  });

  it("leaves a bad address out, stores the rest of the card and says how many", async () => {
    const bad = "https://example.com/tracker.png";
    const summary = await run(list({ medium: bad, heroMedium: `${HOST}/h.png` }));
    expect(summary).toMatchObject({ outcome: "success", cards: 1, picturesRejected: 1 });
    expect(await stored()).toMatchObject([
      { name: "Knight", picture: null, hero: `${HOST}/h.png` },
    ]);
    expect(await run(cardsText)).toMatchObject({ picturesRejected: 0 });
  });

  it("sends the owner one warning naming the card, without the address, and still succeeds", async () => {
    const check = `${HC_HOST}/cards`;
    const jobEnv = syncEnv({
      CR_API_MODE: "live",
      CR_API_KEY: API_KEY,
      SENTRY_DSN,
      HC_CARD_LIST_SYNC_URL: check,
    });
    const body = list({ medium: "https://example.com/tracker.png" });
    const seen = mockNetwork({ api: () => new Response(body) });
    await deliver(message, jobEnv);
    await sentrySettled(seen, 1);
    expect(seen.sentryEvents).toHaveLength(1);
    expect(seen.sentryEvents[0]).toContain(
      '"message":"Card picture address refused: Knight (2026-12-10)"',
    );
    expect(seen.sentryEvents[0]).toContain('"level":"warning"');
    expect(seen.sentryEvents[0]).not.toContain("tracker.png");
    expect(logs.text()).not.toContain("tracker.png");
    expect(seen.pings).toEqual([check]);
  });

  it("replay never replaces a newer address with an older one (FR-034)", async () => {
    await run(list({ medium: `${HOST}/old.png` }), "2026-12-09T05:15:02.000Z");
    await run(list({ medium: `${HOST}/new.png` }));
    const key = await importBattleIdKey(env);
    const now = () => new Date("2026-12-10T06:00:00.000Z");
    await replayRaw(env.DB, { key, ownerTag: OWNER_TAG, now, parserVersion: 99, schemas: {} });
    expect(await stored()).toMatchObject([{ picture: `${HOST}/new.png` }]);
  });
});
