// Helpers for F4b's route tests: synthetic decks of real card IDs, and the two tabs' responses.
import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import {
  LadderSchema,
  WarSchema,
  type Card,
  type Ladder,
  type War,
} from "../../src/deck-doctor/contract";
import type { Env } from "../../src/env";
import worker from "../../src/index";
import { STORED } from "./doctor-deck";
import { OWNER_TAG } from "./f2";
import { getDoctor, getEvidence, type TestCard } from "./f4";
import { syncEnv } from "./sync";

export const getLadder = async (): Promise<Ladder> =>
  LadderSchema.parse(await getDoctor("/ladder"));

/** The Ladder deck of a response that has one. */
export async function getLadderDeck() {
  const { deck } = await getLadder();
  if (!deck) throw new Error("no Ladder deck");
  return deck;
}

export const getWar = async (): Promise<War> => WarSchema.parse(await getDoctor("/war"));

export const namesOf = (cards: readonly Pick<Card, "name">[]) => cards.map((c) => c.name);

/** Stores the cards of doctor-deck.ts, with names and costs. */
export async function storeCardList(): Promise<void> {
  await env.DB.batch(
    [...STORED].map(([id, { name, elixirCost }]) =>
      env.DB.prepare("INSERT INTO card (id, name, elixir_cost) VALUES (?, ?, ?)").bind(
        id,
        name,
        elixirCost,
      ),
    ),
  );
}

/** The owner's collection in their latest profile snapshot: these cards, `below` their maximum. */
export async function storeCollection(cards: TestCard[], takenAt = "2026-12-10T09:00:00.000Z") {
  const owned = cards.map((card) => {
    const { id, below = 0, maxLevel = 16 } = typeof card === "number" ? { id: card } : card;
    return { id, level: maxLevel - below, maxLevel };
  });
  await env.DB.prepare(
    `INSERT INTO profile_snapshot (player_tag, taken_at, trophies, best_trophies, current_deck, cards)
     VALUES (?, ?, 7000, 7000, '[]', ?)`,
  )
    .bind(OWNER_TAG, takenAt, JSON.stringify(owned))
    .run();
}

interface Claimed {
  claim: string;
  battles: number;
}

/** Every claim in part of a response, with the number of battles it says it counts. */
export function claimsIn(value: unknown): Claimed[] {
  if (typeof value !== "object" || value === null) return [];
  const { claim, battles } = value as { claim?: unknown; battles?: unknown };
  const own = typeof claim === "string" && typeof battles === "number" ? [{ claim, battles }] : [];
  return [...own, ...Object.values(value).flatMap(claimsIn)];
}

/** For each claim: what it says it counts, and how many battles its evidence lists. */
export const countedAndListed = async (claims: Claimed[], deck: string, mode: string) => {
  const found: { claim: string; counted: number; listed: number }[] = [];
  for (const { claim, battles } of claims) {
    const evidence = await getEvidence(claim, deck, mode);
    found.push({ claim, counted: battles, listed: evidence.battles.length });
  }
  return found;
};

/** A request nobody signed. */
export const getWithoutToken = (path: string): Promise<Response> =>
  (
    worker as unknown as {
      fetch: (request: Request, env: Env, ctx: ExecutionContext) => Promise<Response>;
    }
  ).fetch(new Request(`https://example.com${path}`), syncEnv(), createExecutionContext());
