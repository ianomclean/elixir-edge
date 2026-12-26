// The card list sync job (specs/003-today-screen FR-016, research.md R7): once a day, stores each
// card's ID, name and elixir cost (specs/004-deck-doctor FR-017). A card missing from a later list is kept, so older battles can be named.
import type { CardListSyncMessage, Env } from "../env";
import { keepRaw, NO_TAG } from "./raw-store";
import type { Cards } from "./schemas";
import { fetchStep, prepareApi, runSyncJob, type F2Deps } from "./sync-run";

export type CardListEnv = Pick<Env, "DB" | "CR_API_MODE" | "CR_API_BASE_URL" | "CR_API_KEY">;

/**
 * Stores the listed cards in one statement; returns how many rows changed. A live list also
 * updates changed names and costs. A replayed one only adds cards: it may be older than what is
 * stored, and a stored card without a cost may be one the game gives none.
 */
export async function storeCards(
  db: D1Database,
  list: Cards,
  existing: "update" | "keep",
): Promise<number> {
  const cards = list.items.map(({ id, name, elixirCost }) => ({ id, name, elixirCost }));
  const onConflict =
    existing === "update"
      ? `DO UPDATE SET name = excluded.name, elixir_cost = excluded.elixir_cost
         WHERE name <> excluded.name OR elixir_cost IS NOT excluded.elixir_cost`
      : "DO NOTHING";
  const result = await db
    .prepare(
      `INSERT INTO card (id, name, elixir_cost)
       SELECT json_extract(value, '$.id'), json_extract(value, '$.name'),
         json_extract(value, '$.elixirCost') FROM json_each(?)
       WHERE true ON CONFLICT (id) ${onConflict}`,
    )
    .bind(JSON.stringify(cards))
    .run();
  return result.meta.changes;
}

export interface CardListSummary extends Record<string, unknown> {
  cards: number | null;
  cardsChanged: number | null;
}

export async function runCardListSync(
  env: CardListEnv,
  message: CardListSyncMessage,
  deps: F2Deps = {},
) {
  const ready = prepareApi(env, deps);
  const summary: CardListSummary = { cards: null, cardsChanged: null };
  return runSyncJob(
    env.DB,
    {
      kind: "card-list-sync",
      scheduledTime: message.scheduledTime,
      now: deps.now ?? (() => new Date()),
      summary,
      ...("kind" in ready ? { prepareFailure: ready } : {}),
    },
    async (run) => {
      if ("kind" in ready) return;
      const { api } = ready;
      const result = await fetchStep(run, "cards", NO_TAG, () => api.fetchCards());
      if (!result) return;
      summary.cards = result.data.items.length;
      summary.cardsChanged = await storeCards(run.db, result.data, "update");
      await keepRaw(run.db, {
        endpoint: "cards",
        tag: NO_TAG,
        fetchedAt: result.fetchedAt,
        raw: result.raw,
      });
    },
  );
}
