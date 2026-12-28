// One page of the battles behind a claim, with both decks (specs/004-deck-doctor FR-023). Reads no
// tag, so the 90-day deletion of other players' tags changes nothing (FR-026).
import { z } from "zod";
import { StoredCardSchema } from "../battles/normalise";
import { gameLevel, topLevelOf, type StoredLevel } from "./card-levels";
import type { Claim } from "./claims";
import type { Evidence, LevelledCard } from "./contract";
import type { Battles, Mode } from "./records";
import { shownCard, shownDeck, type StoredCards } from "./views";

export const PAGE_SIZE = 25;

const DecksSchema = z.array(z.array(StoredCardSchema));

interface EvidenceRow {
  row: number;
  time: string;
  mode: Evidence["battles"][number]["mode"];
  result: Evidence["battles"][number]["result"];
  ownCrowns: number;
  opponentCrowns: number;
  own: string;
  /** JSON: every opponent's cards. */
  opponents: string;
}

export interface EvidenceRequest {
  name: string;
  claim: Claim;
  deck: string | null;
  mode: Mode | null;
  /** 1 and up. */
  page: number;
}

export async function loadEvidence(
  db: D1Database,
  battles: Battles,
  cards: StoredCards,
  owned: readonly StoredLevel[],
  { name, claim, deck, mode: ofMode, page }: EvidenceRequest,
): Promise<Evidence> {
  const counted = claim.select(battles);
  const rows = counted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((b) => b.row);
  const { results } = await db
    .prepare(
      `SELECT me.rowid AS row, b.battle_time AS time, b.mode_class AS mode, b.result,
         b.owner_crowns AS ownCrowns, b.opponent_crowns AS opponentCrowns, me.cards AS own,
         (SELECT json_group_array(json(o.cards)) FROM battle_player o
          WHERE o.battle_id = me.battle_id AND o.role = 'opponent') AS opponents
       FROM json_each(?) listed
       CROSS JOIN battle_player me ON me.rowid = listed.value
       CROSS JOIN battle b ON b.battle_id = me.battle_id`,
    )
    .bind(JSON.stringify(rows))
    .all<EvidenceRow>();
  const byRow = new Map(
    results.map((r) => [
      r.row,
      {
        ...r,
        own: DecksSchema.parse([JSON.parse(r.own)]).flat(),
        opponents: DecksSchema.parse(JSON.parse(r.opponents)),
      },
    ]),
  );
  const shown = [...byRow.values()].flatMap(({ own, opponents }) => [own, ...opponents]);
  const topLevel = topLevelOf(owned, ...shown);

  const named = (deckCards: z.infer<typeof DecksSchema>[number]): LevelledCard[] =>
    deckCards.map(({ id, slot, level, maxLevel }) => ({
      ...shownCard(cards, id, slot),
      slot,
      level: gameLevel({ level, maxLevel }, topLevel),
    }));
  return {
    claim: name,
    card: claim.cardId === null ? null : shownCard(cards, claim.cardId),
    deck: deck === null ? null : shownDeck(cards, deck),
    mode: ofMode,
    total: counted.length,
    page,
    pages: Math.ceil(counted.length / PAGE_SIZE),
    battles: rows.flatMap((id) => {
      const row = byRow.get(id);
      if (!row) return [];
      const { time, mode, result, ownCrowns, opponentCrowns } = row;
      const decks = { own: named(row.own), opponents: row.opponents.map(named) };
      return [{ time, mode, result, ownCrowns, opponentCrowns, ...decks }];
    }),
  };
}
