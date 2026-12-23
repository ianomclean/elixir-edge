// Helpers for F2 tests: member lists of any size derived from the recorded members.json, and a game
// API client that answers by path. Every tag and name is synthetic. Nothing here calls the real API.
import { env } from "cloudflare:workers";
import clanFixture from "../fixtures/clan.json";
import membersFixture from "../fixtures/members.json";
import { createGameApiClient } from "../../src/ingest/client";
import { API_KEY, isHang, type Reply } from "./sync";

export const CLAN_TAG = "#PQL00002";
export const OWNER_TAG = "#PQL00000";

const TAG_ALPHABET = "0289PYLQGRJCUV";

/** Synthetic member tag n (< 196): #PQLL + two tag characters. */
export function memberTag(n: number): string {
  const a = TAG_ALPHABET.charAt(Math.floor(n / TAG_ALPHABET.length));
  const b = TAG_ALPHABET.charAt(n % TAG_ALPHABET.length);
  return `#PQLL${a}${b}`;
}

export const memberName = (n: number) => `Test Player ${String(700 + n).padStart(3, "0")}`;

type Member = (typeof membersFixture.items)[number];

/** The API's lastSeen format for a time. */
export const apiTime = (iso: string) => iso.replace(/[-:]/g, "");

/** Member n, shaped like members.json's items, with fields overridden. */
export function member(n: number, overrides: Partial<Member> = {}): Member {
  const template = membersFixture.items[0];
  if (!template) throw new Error("members.json is empty");
  return { ...template, tag: memberTag(n), name: memberName(n), ...overrides };
}

/** The owner as a member-list entry. */
export function ownerMember(overrides: Partial<Member> = {}): Member {
  const owner = membersFixture.items.find((m) => m.tag === OWNER_TAG);
  if (!owner) throw new Error("members.json has no owner");
  return { ...owner, ...overrides };
}

/** A /clans/{tag}/members body: the owner (unless left out) and members 0..count-1. */
export function memberList(
  count: number,
  options: { owner?: boolean; extra?: Member[]; skip?: number[] } = {},
): string {
  const items = [
    ...(options.owner === false ? [] : [ownerMember()]),
    ...Array.from({ length: count }, (_, n) => n)
      .filter((n) => !options.skip?.includes(n))
      .map((n) => member(n)),
    ...(options.extra ?? []),
  ];
  return JSON.stringify({ items, paging: { cursors: {} } });
}

/** A /clans/{tag} body with its member count. */
export function clanBody(members = clanFixture.members): string {
  return JSON.stringify({ ...clanFixture, members });
}

/**
 * A client answering by path: the first route whose pattern matches gives the replies, taken in
 * order (the last one repeats). Unmatched paths get 404. Records every requested path.
 */
export function routeApi(routes: [RegExp, Reply[]][], now?: () => Date) {
  const calls: string[] = [];
  const queues = routes.map(([pattern, replies]): [RegExp, Reply[]] => [pattern, [...replies]]);
  const api = createGameApiClient({
    baseUrl: "https://proxy.example.test/v1",
    apiKey: API_KEY,
    minIntervalMs: 0,
    maxRetries: 0,
    ...(now ? { now } : {}),
    fetch: (input) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      const path = decodeURIComponent(url.pathname);
      calls.push(path);
      const queue = queues.find(([pattern]) => pattern.test(path))?.[1];
      const reply = queue && (queue.length > 1 ? queue.shift() : queue[0]);
      if (reply === undefined) return Promise.resolve(new Response("no fixture", { status: 404 }));
      if (isHang(reply)) return new Promise<Response>(() => undefined);
      const { status, body } = typeof reply === "string" ? { status: 200, body: reply } : reply;
      return Promise.resolve(new Response(body ?? "", { status }));
    },
  });
  return { api, calls };
}

/** Deletes every F2 row (and F1's, through the caller's clearSyncTables). */
export async function clearF2Tables(): Promise<void> {
  await env.DB.batch(
    [
      "race_participant",
      "race_clan",
      "race_snapshot",
      "finished_race_clan",
      "finished_race",
      "member_snapshot",
      "clan_member",
      "clan_snapshot",
    ].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
}
