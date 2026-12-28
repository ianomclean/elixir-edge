// The responses of the deck doctor routes (specs/006-deck-doctor-v2/contracts/deck-doctor-api.md). The
// source for apps/api/openapi.json and the web app's types. Every object is strict: a field that
// isn't listed here, such as a player's name or tag, can't be sent (FR-026).
import { z } from "zod";

const count = z.int().min(1);

export const CardSchema = z.strictObject({
  id: z.int(),
  /** Null: not stored yet, shown as "unknown card". */
  name: z.string().min(1).nullable(),
});

/** A card as the app shows it (specs/006-deck-doctor-v2 FR-004). */
export const ShownCardSchema = CardSchema.extend({
  elixirCost: z.int().min(0).nullable(),
  /** The address of the game's own picture of it, for its slot if it is in one. */
  picture: z.url().nullable(),
});
export const ShownDeckCardSchema = ShownCardSchema.extend({
  slot: z.enum(["evolution", "hero"]).nullable(),
});
export const LevelledCardSchema = ShownDeckCardSchema.extend({
  /** On the game's own scale, the same for every rarity (FR-011). */
  level: z.int(),
});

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
/** The overall loss rate over the same battles. */
const overall = z.strictObject({ lossPercent: percent, battles: count, claim });

/** The deck's average elixir beside top players' (FR-019, FR-021). */
export const ElixirComparisonSchema = ElixirSchema.extend({
  battles: count,
  claim,
  /** The latest complete sample, or null before the first. */
  sample: z.strictObject({ sampledAt: z.iso.datetime(), outOfDate: z.boolean() }).nullable(),
  /** One for each of the deck's win conditions: the sampled decks that use it too. */
  topPlayers: z.array(
    z.union([
      z.strictObject({ card: CardSchema, decks: count, average: z.number().positive() }),
      z.strictObject({ card: CardSchema, decks: z.literal(0) }),
    ]),
  ),
});

const winRate = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    winPercent: percent,
    battles: z.int().min(5),
    claim,
  }),
  z.strictObject(tooFew),
]);

/** What both tabs say about a deck. Its claims are about this deck in the tab's mode (F4b FR-006). */
const deckFigures = {
  /** Its identity: see records.ts `deckKey`. */
  deck: z.string(),
  /** In the order of its latest battle, which the copy link keeps (FR-019). */
  cards: z.array(LevelledCardSchema).length(8),
  /** The card it is named after, or null: no win condition (FR-008). */
  winCondition: ShownCardSchema.nullable(),
  elixir: ElixirSchema,
  /** Null when no battle with it counts: a war deck may only have been in duels. */
  range: RangeSchema.nullable(),
  winRate,
};

/** Swaps to try, best first: fixed sentences filled with figures, never an AI's (FR-013 to FR-017). */
export const IdeasSchema = z.strictObject({
  /** The battles checked, all with this deck in the tab's mode. */
  battles: z.int().min(0),
  claim,
  items: z
    .array(
      z.strictObject({
        out: LevelledCardSchema,
        /** At the owner's own level. */
        in: LevelledCardSchema,
        /** Every card this deck loses to that the card in answers: "See the fix" looks here. */
        answers: z.array(z.int()),
        reasons: z
          .array(
            z.strictObject({
              kind: z.enum(["gap", "loss", "topPlayers", "levels", "role"]),
              text: z.string().min(1),
              /** The battles behind each of the owner's figures in the text. */
              evidence: z.array(
                z.strictObject({ label: z.string(), claim, battles: z.int().min(0) }),
              ),
              /** For a top-player win rate: which sample, and decks with which win condition. */
              sample: z
                .strictObject({
                  sampledAt: z.iso.datetime(),
                  outOfDate: z.boolean(),
                  winCondition: ShownCardSchema,
                })
                .nullable(),
            }),
          )
          .min(1)
          .max(3),
      }),
    )
    .max(3),
});

const day = z.iso.date();
/** The deck's win rate over the 10 UK days ending on `day` (FR-009). */
const TrendPointSchema = z.discriminatedUnion("status", [
  z.strictObject({
    day,
    status: z.literal("ok"),
    winPercent: percent,
    battles: z.int().min(5),
    claim,
  }),
  z.strictObject({ day, ...tooFew }),
]);

/** What beats this deck (FR-010). */
export const BeatsSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    overall,
    /** Above the overall rate, furthest above first. */
    cards: z
      .array(
        z.strictObject({
          card: ShownCardSchema,
          lossPercent: percent,
          battles: z.int().min(6),
          claim,
        }),
      )
      .max(4),
  }),
  /** No card is in enough battles: `battles` is the most any card is in. */
  z.strictObject(tooFew),
]);

/** One of the five chips (FR-018). */
export const ChipSchema = z.strictObject({
  chip: z.enum(["winCondition", "smallSpell", "bigSpell", "airDefence", "building"]),
  /** `unknown`: missing, unless a card that isn't on the role list does it. */
  status: z.enum(["met", "gap", "unknown"]),
  have: z.int().min(0),
  need: z.int().min(1),
  cards: z.array(ShownCardSchema),
  /** For a big spell that is met: by a big one, or by a second small one. Null otherwise. */
  metBy: z.enum(["bigSpell", "secondSmallSpell"]).nullable(),
});

/** GET /api/deck-doctor/ladder: the Ladder deck tab. Every claim is in mode `ladder_pol`. */
export const LadderSchema = z.strictObject({
  generatedAt: z.iso.datetime(),
  /** Null before the first counted ladder or Path of Legends battle. */
  deck: z
    .strictObject({
      ...deckFigures,
      swaps: IdeasSchema,
      /** Battles it was used in, of the last `of` (50 at most). */
      used: count,
      of: z.int().min(1).max(50),
      elixirComparison: ElixirComparisonSchema,
      /** Oldest first, today last. */
      trend: z.array(TrendPointSchema).length(10),
      beats: BeatsSchema,
      chips: z.array(ChipSchema).length(5),
      /** The deck's cards that are not on the role list. */
      unclassified: z.array(CardSchema),
    })
    .nullable(),
});

/** GET /api/deck-doctor/war: the War decks tab. Every claim is in mode `war` and of its own deck. */
export const WarSchema = z.strictObject({
  generatedAt: z.iso.datetime(),
  /** The war week the decks are from: last week's show until this one has a deck (FR-020). */
  week: z.enum(["this", "last"]),
  /** By number, from 1. Empty when neither week has a deck. */
  decks: z
    .array(
      z.strictObject({
        number: z.int().min(1).max(4),
        ...deckFigures,
        /** Null on a day with no war battles: a training day, or no race. */
        playedToday: z.boolean().nullable(),
        swaps: IdeasSchema,
      }),
    )
    .max(4),
  /** Each card in two or more of the decks, and their numbers (FR-023). */
  shared: z.array(
    z.strictObject({ card: ShownCardSchema, decks: z.array(z.int().min(1).max(4)).min(2) }),
  ),
  differentCards: z.int().min(0).max(32),
  /** The number of the deck to open with (FR-024). */
  selected: z.int().min(1).max(4),
});

/** One page of the battles behind a claim (FR-023). */
export const EvidenceSchema = z.strictObject({
  claim,
  /** The card the claim is about, if any. */
  card: ShownCardSchema.nullable(),
  /** The deck the claim is about, or null for all decks. */
  deck: z.array(ShownDeckCardSchema).length(8).nullable(),
  /** The mode the claim is about, or null for all. */
  mode: mode.nullable(),
  /** The claim's n. */
  total: z.int().min(0),
  page: z.int().min(1),
  pages: z.int().min(0),
  /** Newest first. */
  battles: z.array(
    z.strictObject({
      time: z.iso.datetime(),
      mode,
      result: z.enum(["win", "loss", "draw"]),
      ownCrowns: z.int().min(0),
      opponentCrowns: z.int().min(0),
      own: z.array(LevelledCardSchema),
      /** One deck for each opponent: every claim counts one-deck battles, so one. */
      opponents: z.array(z.array(LevelledCardSchema)),
    }),
  ),
});

export type Card = z.infer<typeof CardSchema>;
export type Elixir = z.infer<typeof ElixirSchema>;
export type Range = z.infer<typeof RangeSchema>;
export type ElixirComparison = z.infer<typeof ElixirComparisonSchema>;
export type ShownCard = z.infer<typeof ShownCardSchema>;
export type ShownDeckCard = z.infer<typeof ShownDeckCardSchema>;
export type LevelledCard = z.infer<typeof LevelledCardSchema>;
export type Ladder = z.infer<typeof LadderSchema>;
export type Ideas = z.infer<typeof IdeasSchema>;
export type LadderView = NonNullable<Ladder["deck"]>;
export type War = z.infer<typeof WarSchema>;
export type WarDeckView = War["decks"][number];
export type Beats = z.infer<typeof BeatsSchema>;
export type Chip = z.infer<typeof ChipSchema>;
export type TrendPoint = LadderView["trend"][number];
export type Evidence = z.infer<typeof EvidenceSchema>;
