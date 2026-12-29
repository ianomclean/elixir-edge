// Helpers for the top-deck sample's tests: rankings and battle logs for any number of synthetic
// players, and the messages a run sends.
import { env } from "cloudflare:workers";
import type { Env, JobMessage } from "../../src/env";
import topPlayerLog from "../fixtures/battlelog-top-player.json";
import { memberTag } from "./f2";
import { syncEnv } from "./sync";

export const SAMPLED_AT = "2026-12-10T07:15:00.000Z";
const FIXTURE_TAG = "#PQL0008Q";

/** A /locations/{id}/pathoflegend/players body listing these players. */
export const rankingOf = (tags: string[]) =>
  JSON.stringify({
    items: tags.map((tag, i) => ({
      tag,
      name: "Test Player 300",
      expLevel: 60,
      eloRating: 3400 - i,
      rank: i + 1,
    })),
    paging: { cursors: {} },
  });

export const players = (n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => memberTag(from + i));

/** The recorded top-player log as this player's: their deck is Hog Rider at 2.625 elixir. */
export const logOf = (tag: string) => JSON.stringify(topPlayerLog).replaceAll(FIXTURE_TAG, tag);

export interface Sent {
  message: JobMessage;
  delaySeconds: number | undefined;
}

/** The test env with a queue that records what is sent to it. */
export function queueEnv(overrides: Parameters<typeof syncEnv>[0] = {}): {
  env: Env;
  sent: Sent[];
} {
  const sent: Sent[] = [];
  const JOBS = {
    send: (message: JobMessage, options?: QueueSendOptions) => {
      sent.push({ message, delaySeconds: options?.delaySeconds });
      return Promise.resolve();
    },
  } as unknown as Queue<JobMessage>;
  return { env: { ...syncEnv(overrides), JOBS }, sent };
}

export const sampleRows = async () => ({
  samples: (
    await env.DB.prepare(
      "SELECT sampled_at, batch, players_read FROM top_deck_sample ORDER BY sampled_at, batch",
    ).all()
  ).results,
  counts: (
    await env.DB.prepare(
      `SELECT sampled_at, batch, card_id, decks, average_elixir FROM top_deck_win_condition
       ORDER BY sampled_at, batch, card_id`,
    ).all()
  ).results,
});

/** Stored pairs, by win condition and card. */
export const pairRows = async (where = "1") =>
  (
    await env.DB.prepare(
      `SELECT sampled_at, batch, win_condition_id AS wc, card_id AS card, battles, wins
       FROM top_deck_pair WHERE ${where} ORDER BY sampled_at, batch, wc, card`,
    ).all()
  ).results;

export async function clearTopDecks(): Promise<void> {
  await env.DB.batch(
    ["top_deck_sample", "top_deck_win_condition", "top_deck_pair"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
}
