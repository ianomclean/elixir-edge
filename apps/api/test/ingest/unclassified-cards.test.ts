import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearTodayTables } from "../support/f3";
import { deliver, HC_HOST, mockNetwork, SENTRY_DSN, sentrySettled } from "../support/queue";
import { API_KEY, captureLogs, clearSyncTables, syncEnv } from "../support/sync";

// After each daily card list, the owner hears of any stored card that isn't on the card-role list
// (specs/004-deck-doctor FR-015).
const CHECK = `${HC_HOST}/cards`;
const messageOn = (day: string) => ({
  kind: "card-list-sync",
  scheduledTime: `${day}T05:15:00.000Z`,
});
const jobEnv = () =>
  syncEnv({ CR_API_MODE: "live", CR_API_KEY: API_KEY, SENTRY_DSN, HC_CARD_LIST_SYNC_URL: CHECK });
const list = (...cards: [number, string][]) =>
  JSON.stringify({ items: cards.map(([id, name]) => ({ id, name, rarity: "common" })) });

interface SentryEvent {
  level?: string;
  message?: string;
  fingerprint?: string[];
}
/** The event in a Sentry envelope: the line after its item header. */
const eventOf = (envelope: string): SentryEvent => {
  const lines = envelope.split("\n");
  const header = lines.findIndex((line) => line.includes('"type":"event"'));
  return JSON.parse(lines[header + 1] ?? "{}") as SentryEvent;
};
async function runWith(body: string, expected: number, day: string, status = 200) {
  const seen = mockNetwork({ api: () => new Response(body, { status }) });
  await deliver(messageOn(day), jobEnv());
  await sentrySettled(seen, expected);
  return { events: seen.sentryEvents, pings: seen.pings };
}

beforeEach(async () => {
  await clearSyncTables();
  await clearTodayTables();
  captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("cards not on the card-role list, after card-list-sync (FR-015)", () => {
  it("sends one warning for each, naming the card and nothing else, and still succeeds", async () => {
    const cards = list([26000000, "Knight"], [26999998, "New Card"], [26999999, "Newer Card"]);
    const { events, pings } = await runWith(cards, 2, "2026-12-10");
    expect(events.map(eventOf)).toEqual([
      expect.objectContaining({
        level: "warning",
        message: "Card not classified: New Card (2026-12-10)",
        fingerprint: ["card-not-classified", "New Card"],
      }),
      expect.objectContaining({
        level: "warning",
        message: "Card not classified: Newer Card (2026-12-10)",
      }),
    ]);
    expect(events.join()).not.toMatch(/#[0289PYLQGRJCUV]{3,}/);
    expect(events.join()).not.toContain(API_KEY);
    expect(pings).toEqual([CHECK]);
  });

  it("warns again the next day, also of a stored card the newest list leaves out", async () => {
    await runWith(list([26999998, "New Card"]), 1, "2026-12-11");
    vi.restoreAllMocks();
    captureLogs();
    const { events } = await runWith(list([26000000, "Knight"]), 1, "2026-12-12");
    expect(events.map((e) => eventOf(e).message)).toEqual([
      "Card not classified: New Card (2026-12-12)",
    ]);
  });

  it("sends nothing when every stored card is on the list", async () => {
    expect((await runWith(list([26000000, "Knight"]), 0, "2026-12-13")).events).toEqual([]);
  });

  it("sends only the failure when the list can't be fetched", async () => {
    await runWith(list([26999998, "New Card"]), 1, "2026-12-14");
    vi.restoreAllMocks();
    captureLogs();
    const { events, pings } = await runWith("{}", 1, "2026-12-15", 404);
    expect(events).toHaveLength(1);
    expect(events[0]).not.toContain("not classified");
    expect(pings).toEqual([`${CHECK}/fail`]);
  });
});
