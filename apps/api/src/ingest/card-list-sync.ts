// The card list sync job (specs/003-today-screen FR-016, research.md R7): once a day, stores each
// card's ID, name and elixir cost (specs/004-deck-doctor FR-017). A card missing from a later list
// is kept, so older battles can be named. It also stores the addresses of the card's pictures
// (specs/006-deck-doctor-v2 FR-033), and leaves out any that isn't on the API's picture host. Then
// warns the owner of any such card, and of any that isn't on the card-role list (F4 FR-015).
import { captureMessage } from "@sentry/cloudflare";
import { cardPictures } from "../cards/pictures";
import { notClassified } from "../deck-doctor/card-roles";
import type { CardListSyncMessage, Env } from "../env";
import { keepRaw, NO_TAG } from "./raw-store";
import type { Cards } from "./schemas";
import { fetchStep, prepareApi, runSyncJob, type F2Deps } from "./sync-run";

export type CardListEnv = Pick<Env, "DB" | "CR_API_MODE" | "CR_API_BASE_URL" | "CR_API_KEY">;

export interface StoredCards {
  /** How many rows changed. */
  changed: number;
  /** Names of the cards with a picture address that was left out. */
  picturesRejected: string[];
}

/**
 * Stores the listed cards in one statement. A live list also updates changed names, costs and picture
 * addresses. A replayed one only adds cards: it may be older than what is stored, and a stored card
 * without a cost or picture may be one the game gives none.
 */
export async function storeCards(
  db: D1Database,
  list: Cards,
  existing: "update" | "keep",
): Promise<StoredCards> {
  const picturesRejected: string[] = [];
  const cards = list.items.map(({ id, name, elixirCost, iconUrls }) => {
    const { rejected, ...pictures } = cardPictures(iconUrls);
    if (rejected) picturesRejected.push(name);
    return { id, name, elixirCost, ...pictures };
  });
  const onConflict =
    existing === "update"
      ? `DO UPDATE SET name = excluded.name, elixir_cost = excluded.elixir_cost,
           picture = excluded.picture, picture_evolution = excluded.picture_evolution,
           picture_hero = excluded.picture_hero
         WHERE name <> excluded.name OR elixir_cost IS NOT excluded.elixir_cost
           OR picture IS NOT excluded.picture
           OR picture_evolution IS NOT excluded.picture_evolution
           OR picture_hero IS NOT excluded.picture_hero`
      : "DO NOTHING";
  const result = await db
    .prepare(
      `INSERT INTO card (id, name, elixir_cost, picture, picture_evolution, picture_hero)
       SELECT json_extract(value, '$.id'), json_extract(value, '$.name'),
         json_extract(value, '$.elixirCost'), json_extract(value, '$.picture'),
         json_extract(value, '$.pictureEvolution'), json_extract(value, '$.pictureHero')
       FROM json_each(?)
       WHERE true ON CONFLICT (id) ${onConflict}`,
    )
    .bind(JSON.stringify(cards))
    .run();
  return { changed: result.meta.changes, picturesRejected };
}

/** One warning per card and day, as below. The address itself is left out: it isn't trusted. */
function warnOfPictures(names: readonly string[], scheduledTime: string): void {
  for (const name of names) {
    captureMessage(`Card picture address refused: ${name} (${scheduledTime.slice(0, 10)})`, {
      level: "warning",
      fingerprint: ["card-picture-refused", name],
    });
  }
}

/**
 * One Sentry warning for each stored card that isn't on the card-role list; returns how many. It
 * holds the card's name and the day only. The day is there because Sentry's client drops an event
 * identical to its last one; the fingerprint keeps each card's daily warnings in one Sentry issue.
 */
async function warnOfUnclassified(db: D1Database, scheduledTime: string): Promise<number> {
  const { results } = await db
    .prepare("SELECT id, name FROM card")
    .all<{ id: number; name: string }>();
  const cards = notClassified(results);
  for (const { name } of cards) {
    captureMessage(`Card not classified: ${name} (${scheduledTime.slice(0, 10)})`, {
      level: "warning",
      fingerprint: ["card-not-classified", name],
    });
  }
  return cards.length;
}

export interface CardListSummary extends Record<string, unknown> {
  cards: number | null;
  cardsChanged: number | null;
  cardsNotClassified: number | null;
  picturesRejected: number | null;
}

export async function runCardListSync(
  env: CardListEnv,
  message: CardListSyncMessage,
  deps: F2Deps = {},
) {
  const ready = prepareApi(env, deps);
  const summary: CardListSummary = {
    cards: null,
    cardsChanged: null,
    cardsNotClassified: null,
    picturesRejected: null,
  };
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
      const { changed, picturesRejected } = await storeCards(run.db, result.data, "update");
      summary.cardsChanged = changed;
      summary.picturesRejected = picturesRejected.length;
      await keepRaw(run.db, {
        endpoint: "cards",
        tag: NO_TAG,
        fetchedAt: result.fetchedAt,
        raw: result.raw,
      });
      warnOfPictures(picturesRejected, message.scheduledTime);
      summary.cardsNotClassified = await warnOfUnclassified(run.db, message.scheduledTime);
    },
  );
}
