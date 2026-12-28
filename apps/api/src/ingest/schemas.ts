import { z } from "zod";

// Zod schemas for the game API responses we use. Only the fields the app relies on are declared;
// objects are loose so new upstream fields don't break ingestion (raw JSON is kept for replay).

const Tag = z.string().regex(/^#[0289PYLQGRJCUV]+$/);

const CardSchema = z.looseObject({
  name: z.string(),
  id: z.number().int(),
  rarity: z.string(),
  elixirCost: z.number().int().min(0).optional(),
});

const PlayerCardSchema = CardSchema.extend({
  level: z.number().int(),
  maxLevel: z.number().int(),
  /** 1: played in the Evolution slot, 2: the Hero slot (research.md R9). Absent otherwise. */
  evolutionLevel: z.number().int().optional(),
});

const ClanRefSchema = z.looseObject({ tag: Tag, name: z.string(), badgeId: z.number().int() });

export const PlayerSchema = z.looseObject({
  tag: Tag,
  name: z.string(),
  expLevel: z.number().int(),
  trophies: z.number().int(),
  bestTrophies: z.number().int(),
  wins: z.number().int(),
  losses: z.number().int(),
  clan: ClanRefSchema.optional(),
  currentDeck: z.array(PlayerCardSchema),
  cards: z.array(PlayerCardSchema),
  currentPathOfLegendSeasonResult: z
    .looseObject({
      leagueNumber: z.number().int(),
      trophies: z.number().int(),
      rank: z.number().int().nullable(),
    })
    .optional(),
});

const BattlePlayerSchema = z.looseObject({
  tag: Tag,
  name: z.string(),
  crowns: z.number().int(),
  cards: z.array(PlayerCardSchema),
  clan: ClanRefSchema.optional(),
  startingTrophies: z.number().int().optional(),
  /** Trophy or Path of Legends change. */
  trophyChange: z.number().int().optional(),
});

export const BattleSchema = z.looseObject({
  type: z.string(),
  battleTime: z.string().regex(/^\d{8}T\d{6}\.\d{3}Z$/),
  gameMode: z.looseObject({ id: z.number().int(), name: z.string() }),
  team: z.array(BattlePlayerSchema).min(1),
  opponent: z.array(BattlePlayerSchema).min(1),
  /** Boat battles only: whether the owner's side won. */
  boatBattleWon: z.boolean().optional(),
});

export const BattleLogSchema = z.array(BattleSchema);

const ClanMemberSchema = z.looseObject({
  tag: Tag,
  name: z.string(),
  role: z.string(),
  lastSeen: z.string(),
  trophies: z.number().int(),
  donations: z.number().int(),
  donationsReceived: z.number().int(),
});

export const ClanSchema = z.looseObject({
  tag: Tag,
  name: z.string(),
  clanScore: z.number().int(),
  clanWarTrophies: z.number().int(),
  members: z.number().int(),
  memberList: z.array(ClanMemberSchema),
});

/** /clans/{tag}/members (F2 FR-004). */
export const ClanMembersSchema = z.looseObject({ items: z.array(ClanMemberSchema) });

const RaceParticipantSchema = z.looseObject({
  tag: Tag,
  name: z.string(),
  fame: z.number().int(),
  decksUsed: z.number().int(),
  /** Absent outside war days on some responses; read as 0 (F2 research.md R8). */
  decksUsedToday: z.number().int().optional(),
});

const RaceClanSchema = z.looseObject({
  tag: Tag,
  name: z.string(),
  fame: z.number().int(),
  participants: z.array(RaceParticipantSchema),
  /** API time; a 1969/1970 placeholder until the clan finishes. */
  finishTime: z.string().optional(),
});

export const CurrentRiverRaceSchema = z.looseObject({
  state: z.string(),
  periodType: z.string(),
  periodIndex: z.number().int().optional(),
  clan: RaceClanSchema,
  clans: z.array(RaceClanSchema),
});

/** /clans/{tag}/riverracelog (F2 FR-009). Participants are validated, never stored. */
export const RiverRaceLogSchema = z.looseObject({
  items: z.array(
    z.looseObject({
      seasonId: z.number().int(),
      sectionIndex: z.number().int(),
      createdDate: z.string().regex(/^\d{8}T\d{6}\.\d{3}Z$/),
      standings: z.array(
        z.looseObject({
          rank: z.number().int(),
          trophyChange: z.number().int().optional(),
          clan: RaceClanSchema,
        }),
      ),
    }),
  ),
});

/**
 * /cards (F3 FR-016). An empty list or name is a changed response, not a game without cards. Pictures
 * are checked one by one when stored (src/cards/pictures.ts): a bad one must not lose the whole list.
 */
export const CardsSchema = z.looseObject({
  items: z
    .array(CardSchema.extend({ name: z.string().min(1), iconUrls: z.unknown().optional() }))
    .min(1),
  supportItems: z.array(CardSchema).optional(),
});

/**
 * /locations/{id}/rankings/clans (F3 FR-015). An empty list is a changed response: stored, it would
 * read as "not in the top 0".
 */
export const ClanRankingsSchema = z.looseObject({
  items: z.array(z.looseObject({ tag: Tag, rank: z.number().int().min(1) })).min(1),
});

export const PathOfLegendPlayersSchema = z.looseObject({
  items: z.array(
    z.looseObject({
      tag: Tag,
      name: z.string(),
      eloRating: z.number().int(),
      rank: z.number().int(),
    }),
  ),
});

export type Player = z.infer<typeof PlayerSchema>;
export type Battle = z.infer<typeof BattleSchema>;
export type BattleLog = z.infer<typeof BattleLogSchema>;
export type Clan = z.infer<typeof ClanSchema>;
export type CurrentRiverRace = z.infer<typeof CurrentRiverRaceSchema>;
export type ClanMembers = z.infer<typeof ClanMembersSchema>;
export type RiverRaceLog = z.infer<typeof RiverRaceLogSchema>;
export type ClanRankings = z.infer<typeof ClanRankingsSchema>;
export type Cards = z.infer<typeof CardsSchema>;
export type PathOfLegendPlayers = z.infer<typeof PathOfLegendPlayersSchema>;
