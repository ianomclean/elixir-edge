// The keyed battle ID (contracts/battle-id.md, FR-005, FR-016, FR-019):
//   hex(HMAC-SHA-256(BATTLE_ID_KEY, "v1|" + battleTimeIso + "|" + sorted normalised tags))
// The same battle gives the same ID from any participant's log, and the ID can't be recomputed
// by guessing tags without the key. The key is never logged, stored or put in an error.
import type { Env } from "../env";
import { normaliseTag } from "../ingest/client";

const API_BATTLE_TIME = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})\.(\d{3})Z$/;

/** The API's `20261204T093732.819Z` as `2026-12-04T09:37:32.819Z`. */
export function battleTimeToIso(battleTime: string): string {
  const m = API_BATTLE_TIME.exec(battleTime);
  if (!m) throw new Error(`Unexpected battle time format: ${JSON.stringify(battleTime)}`);
  const [, year, month, day, hour, minute, second, ms] = m;
  return `${year ?? ""}-${month ?? ""}-${day ?? ""}T${hour ?? ""}:${minute ?? ""}:${second ?? ""}.${ms ?? ""}Z`;
}

/** BATTLE_ID_KEY is not set: no battle may be stored without a battle ID. */
export class MissingBattleIdKeyError extends Error {
  constructor() {
    super("The BATTLE_ID_KEY secret is not set");
    this.name = "MissingBattleIdKeyError";
  }
}

/** Imports BATTLE_ID_KEY once per run as a non-extractable HMAC signing key. */
export async function importBattleIdKey(env: Pick<Env, "BATTLE_ID_KEY">): Promise<CryptoKey> {
  if (!env.BATTLE_ID_KEY) throw new MissingBattleIdKeyError();
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.BATTLE_ID_KEY),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

/** The battle ID for an API battle time and every player's tag, in any order or case. */
export async function computeBattleId(
  key: CryptoKey,
  battleTime: string,
  tags: readonly string[],
): Promise<string> {
  if (tags.length === 0) throw new Error("A battle ID needs the players' tags");
  const sorted = tags.map(normaliseTag).sort();
  const message = `v1|${battleTimeToIso(battleTime)}|${sorted.join(",")}`;
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
