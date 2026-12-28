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

/** The overall loss rate in the same view. */
const overall = z.strictObject({ lossPercent: percent, battles: count, claim });

export const CardsPanelSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    overall,
    /** Only cards above the overall rate, furthest above first (FR-008). */
    cards: z
      .array(
        z.strictObject({ card: CardSchema, lossPercent: percent, battles: z.int().min(6), claim }),
      )
      .max(10),
    /** Cards in too few battles to judge, and the most battles any of them is in. */
    unjudged: z.strictObject({ cards: z.int().min(0), mostBattles: z.int().min(0), needed: count }),
  }),
  /** No card is in enough battles: `battles` is the most any card is in. */
  z.strictObject(tooFew),
]);

export const ArchetypeSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    /** Null: no listed win condition. */
    archetype: CardSchema.nullable(),
    winPercent: percent,
    battles: z.int().min(4),
    claim,
  }),
  z.strictObject({ archetype: CardSchema.nullable(), ...tooFew }),
]);

/** Card levels against the opponent's (FR-011). */
export const LevelsSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    battles: z.int().min(10),
    claim,
    /** The owner's average card level minus the opponent's. */
    averageGap: z.number(),
    /** Under-levelled, even and over-levelled, in that order. */
    groups: z
      .array(
        z.strictObject({
          group: z.enum(["under", "even", "over"]),
          wins: z.int().min(0),
          losses: z.int().min(0),
          draws: z.int().min(0),
          battles: z.int().min(0),
          claim,
        }),
      )
      .length(3),
  }),
  z.strictObject(tooFew),
]);

/** What beats the owner, in both views (FR-003). */
const matchups = {
  cardsYouLoseTo: CardsPanelSchema,
  /** The lowest win rate first (FR-009), then those met in too few battles. */
  archetypes: z.array(ArchetypeSchema),
  levels: LevelsSchema,
};

const timeRate = { status: z.literal("ok"), winPercent: percent, battles: z.int().min(5), claim };
const hour = z.int().min(0).max(23);
const session = z.enum(["short", "medium", "long"]);

/** When the owner wins and loses, over every battle they played (FR-012). */
export const TimePatternSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    battles: z.int().min(20),
    claim,
    /** UK hours with at least one battle, in the order of the day. */
    hours: z
      .array(
        z.discriminatedUnion("status", [
          z.strictObject({ hour, ...timeRate }),
          z.strictObject({ hour, ...tooFew }),
        ]),
      )
      .max(24),
    /** Sessions of 1 to 3, 4 to 6, and 7 or more battles. */
    sessions: z
      .array(
        z.discriminatedUnion("status", [
          z.strictObject({ session, ...timeRate }),
          z.strictObject({ session, ...tooFew }),
        ]),
      )
      .length(3),
    overall,
    /** Battles straight after 3 or more losses in a row in a session. */
    tilt: z.discriminatedUnion("status", [
      z.strictObject({
        status: z.literal("ok"),
        lossPercent: percent,
        battles: z.int().min(5),
        claim,
      }),
      z.strictObject(tooFew),
    ]),
  }),
  z.strictObject(tooFew),
]);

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
  ...matchups,
  /** For all decks only (FR-003). */
  time: TimePatternSchema,
  /** Every stored card that is not on the role list, in a deck or not (FR-015). */
  unclassified: z.array(CardSchema),
});

export const CoverageSchema = z.strictObject({
  /** The battles with this deck: a coverage gap needs no minimum (FR-006). */
  battles: count,
  claim,
  /** The deck's cards that are not on the role list (FR-015). */
  unclassified: z.array(CardSchema),
  /** In FR-010's order. */
  items: z
    .array(
      z.strictObject({
        item: z.enum([
          "hitsAir",
          "smallSpell",
          "secondSpell",
          "winCondition",
          "tankKiller",
          "building",
        ]),
        status: z.enum(["met", "gap", "optional", "unknown"]),
        have: z.int().min(0),
        need: z.int().min(1),
        cards: z.array(CardSchema),
      }),
    )
    .length(6),
});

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

/** Fixed sentences filled with figures from the other panels, never written by an AI (FR-013). */
export const SuggestionsSchema = z.strictObject({
  /** The battles checked, all with this deck. */
  battles: count,
  claim,
  items: z
    .array(
      z.strictObject({
        text: z.string(),
        /** The battles behind each figure in the text. */
        evidence: z
          .array(
            z.strictObject({
              label: z.string(),
              claim,
              /** `all`: with any deck, as a losing run has none of its own. */
              scope: z.enum(["deck", "all"]),
              battles: count,
            }),
          )
          .min(1),
      }),
    )
    .max(3),
});

export const DeckViewSchema = z.strictObject({
  deck: z.string(),
  cards: Deck,
  range: RangeSchema,
  suggestions: SuggestionsSchema,
  modes: z.array(ModeSchema).length(3),
  coverage: CoverageSchema,
  elixir: ElixirComparisonSchema,
  ...matchups,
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
      /** One deck for each opponent: two in 2v2, which only the time pattern counts. */
      opponents: z.array(z.array(LevelledCardSchema)),
    }),
  ),
});

export type Card = z.infer<typeof CardSchema>;
export type DeckCard = z.infer<typeof DeckCardSchema>;
export type Elixir = z.infer<typeof ElixirSchema>;
export type Range = z.infer<typeof RangeSchema>;
export type Overview = z.infer<typeof OverviewSchema>;
export type Mode = z.infer<typeof ModeSchema>;
export type DeckView = z.infer<typeof DeckViewSchema>;
export type Coverage = z.infer<typeof CoverageSchema>;
export type ElixirComparison = z.infer<typeof ElixirComparisonSchema>;
export type Levels = z.infer<typeof LevelsSchema>;
export type TimePattern = z.infer<typeof TimePatternSchema>;
export type Suggestions = z.infer<typeof SuggestionsSchema>;
export type CardsPanel = z.infer<typeof CardsPanelSchema>;
export type Archetype = z.infer<typeof ArchetypeSchema>;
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
