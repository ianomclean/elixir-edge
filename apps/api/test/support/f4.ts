// Helpers for F4 tests: owner battles with chosen decks, slots, levels, modes and times. Every tag
// is synthetic. Nothing here calls the real API.
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { EvidenceSchema, type Evidence } from "../../src/deck-doctor/contract";
import type { Env } from "../../src/env";
import worker from "../../src/index";
import { HEADER, mintToken } from "./access";
import { CLAN_TAG, OWNER_TAG } from "./f2";
import { deck } from "./f3";
import { syncEnv } from "./sync";

interface Fetcher {
  fetch: (request: Request, env: Env, ctx: ExecutionContext) => Promise<Response>;
}

/** A card ID, or one with a slot or a level below its maximum (default 0). */
export type TestCard =
  number | { id: number; slot?: "evolution" | "hero"; below?: number; maxLevel?: number };

export interface DoctorBattle {
  /** UTC ISO-8601. Default: one hour after the last battle built. */
  time?: string;
  result?: "win" | "loss" | "draw";
  mode?: "ladder_pol" | "war" | "other";
  type?: string;
  /** Default: `deck()`. */
  own?: TestCard[];
  /** One entry per opponent. Default: one opponent with `deck()`. */
  opponents?: TestCard[][];
  teammate?: boolean;
  /** `null`: two clanmates' battle, without the owner. */
  ownerTag?: string | null;
  opponentTag?: string | null;
}

const stored = (cards: TestCard[]) =>
  JSON.stringify(
    cards.map((card, position) => {
      const {
        id,
        slot = null,
        below = 0,
        maxLevel = 16,
      } = typeof card === "number" ? { id: card } : card;
      return {
        id,
        level: maxLevel - below,
        maxLevel,
        evolutionLevel: slot === "evolution" ? 1 : slot === "hero" ? 2 : null,
        slot,
        position,
      };
    }),
  );

let next = 0;
const START = Date.parse("2026-01-05T12:00:00.000Z");
export const hoursLater = (n: number) => new Date(START + n * 3_600_000).toISOString();

function statements(battle: DoctorBattle): D1PreparedStatement[] {
  next += 1;
  const id = `f4-${String(next).padStart(8, "0")}`;
  const time = battle.time ?? hoursLater(next);
  const result = battle.result ?? "win";
  const [own, other] = { win: [1, 0], loss: [0, 1], draw: [0, 0] }[result];
  const ownerTag = battle.ownerTag === undefined ? OWNER_TAG : battle.ownerTag;
  const opponentTag = battle.opponentTag === undefined ? "#PQL00088" : battle.opponentTag;
  const player = (role: string, position: number, tag: string | null, cards: TestCard[]) =>
    env.DB.prepare(
      "INSERT INTO battle_player (battle_id, role, position, tag, cards) VALUES (?, ?, ?, ?, ?)",
    ).bind(id, role, position, tag, stored(cards));
  return [
    env.DB.prepare(
      `INSERT INTO battle (battle_id, battle_time, stored_at, type, game_mode_id, game_mode_name,
         mode_class, owner_crowns, opponent_crowns, result)
       VALUES (?, ?, ?, ?, 72000006, 'Ladder', ?, ?, ?, ?)`,
    ).bind(id, time, time, battle.type ?? "PvP", battle.mode ?? "ladder_pol", own, other, result),
    player(
      ownerTag === null ? "member" : "owner",
      0,
      ownerTag ?? "#PQL00028",
      battle.own ?? deck(),
    ),
    ...(battle.teammate ? [player("teammate", 0, "#PQL00029", deck())] : []),
    ...(battle.opponents ?? [deck()]).map((cards, i) =>
      player("opponent", i, i === 0 ? opponentTag : "#PQL00089", cards),
    ),
  ];
}

/** Stores battles in batches. */
export async function storeDoctorBattles(battles: DoctorBattle[]): Promise<void> {
  for (let i = 0; i < battles.length; i += 25) {
    await env.DB.batch(battles.slice(i, i + 25).flatMap(statements));
  }
}

/** `n` copies of a battle. */
export const times = (n: number, battle: DoctorBattle): DoctorBattle[] =>
  Array.from({ length: n }, () => battle);

/**
 * A deck doctor response's body, through the whole Worker with a valid Access token (mock the certs
 * first) and the synthetic owner.
 */
export async function getDoctor(path: string, status = 200): Promise<unknown> {
  const ctx = createExecutionContext();
  const request = new Request(`https://example.com/api/deck-doctor${path}`, {
    headers: { [HEADER]: await mintToken() },
  });
  const res = await (worker as unknown as Fetcher).fetch(
    request,
    syncEnv({ CR_CLAN_TAG: CLAN_TAG }),
    ctx,
  );
  await waitOnExecutionContext(ctx);
  if (res.status !== status) throw new Error(`${path}: ${String(res.status)}`);
  return res.json();
}

/** Every page of the battles behind a claim. */
export async function getEvidence(
  claim: string,
  deckId?: string,
  mode?: string,
): Promise<Evidence> {
  const query = new URLSearchParams({ claim });
  if (deckId !== undefined) query.set("deck", deckId);
  if (mode !== undefined) query.set("mode", mode);
  const get = async (page: number) =>
    EvidenceSchema.parse(await getDoctor(`/battles?${query.toString()}&page=${String(page)}`));
  const first = await get(1);
  const battles = [...first.battles];
  for (let page = 2; page <= first.pages; page++) battles.push(...(await get(page)).battles);
  return { ...first, battles };
}
