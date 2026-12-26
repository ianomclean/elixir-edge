// The responses of the deck doctor routes (specs/004-deck-doctor/contracts/deck-doctor-api.md). The
// source for apps/api/openapi.json and the web app's types. Every object is strict: a field that
// isn't listed here, such as a player's name or tag, can't be sent (FR-026).
import { z } from "zod";

const count = z.int().min(1);

export const CardSchema = z.strictObject({
  id: z.int(),
  /** Null: not stored yet, shown as "unknown card". */
  name: z.string().min(1).nullable(),
});

export const DeckCardSchema = CardSchema.extend({ slot: z.enum(["evolution", "hero"]).nullable() });

const Deck = z.array(DeckCardSchema).length(8);

export const ElixirSchema = z.strictObject({
  /** Null when no card's cost is known. */
  average: z.number().min(0).nullable(),
  /** Cards with no cost, left out of the average. */
  leftOut: z.array(CardSchema),
});

/** Counted battles, and the first and last one's time (UTC). */
export const RangeSchema = z.strictObject({
  battles: count,
  from: z.iso.datetime(),
  to: z.iso.datetime(),
});

export const OverviewSchema = z.strictObject({
  /** Null before the first counted battle. */
  range: RangeSchema.nullable(),
  /** The most recently played first. */
  decks: z.array(
    z.strictObject({
      deck: z.string(),
      cards: Deck,
      battles: count,
      lastPlayed: z.iso.datetime(),
      elixir: ElixirSchema,
    }),
  ),
});

const percent = z.int().min(0).max(100);
/** A figure below its minimum sample: never the rate itself (FR-006). */
const tooFew = {
  status: z.literal("too_few"),
  battles: z.int().min(0),
  needed: z.int().min(1),
};
/** Names the battles behind a figure, for GET /api/deck-doctor/battles (FR-023). */
const claim = z.string().min(1);

const mode = z.enum(["ladder_pol", "war", "other"]);
export const ModeSchema = z.discriminatedUnion("status", [
  z.strictObject({
    mode,
    status: z.literal("ok"),
    winPercent: percent,
    battles: z.int().min(5),
    claim,
  }),
  z.strictObject({ mode, ...tooFew }),
]);

export const DeckViewSchema = z.strictObject({
  deck: z.string(),
  cards: Deck,
  range: RangeSchema,
  modes: z.array(ModeSchema).length(3),
});

export type Card = z.infer<typeof CardSchema>;
export type DeckCard = z.infer<typeof DeckCardSchema>;
export type Elixir = z.infer<typeof ElixirSchema>;
export type Range = z.infer<typeof RangeSchema>;
export type Overview = z.infer<typeof OverviewSchema>;
export type Mode = z.infer<typeof ModeSchema>;
export type DeckView = z.infer<typeof DeckViewSchema>;
