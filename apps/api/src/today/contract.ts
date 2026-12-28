// The response of GET /api/today (specs/003-today-screen/contracts/today-api.md). The source for
// apps/api/openapi.json and the web app's types. Every object is strict: a field that isn't listed
// here, such as a player's name or tag, can't be sent (FR-002).
import { z } from "zod";

const NoData = z.strictObject({ status: z.literal("no_data") });
const Failed = z.strictObject({ status: z.literal("error") });
/** When the data was fetched (UTC) and whether that is longer ago than its alert window (FR-011). */
const fetched = { fetchedAt: z.iso.datetime(), stale: z.boolean() };

/** A card with its picture: the deck doctor's ShownCard. Node reads this file as it is to write
 * openapi.json, so it can't import that contract. */
const ShownCardSchema = z.strictObject({
  id: z.int(),
  name: z.string().min(1).nullable(),
  elixirCost: z.int().min(0).nullable(),
  picture: z.url().nullable(),
});

export const WarSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("war_day"),
    decksLeft: z.int().min(0).max(4),
    /** Approximate (FR-005). */
    endsAt: z.iso.datetime(),
    ...fetched,
  }),
  /** The shown end has passed and no snapshot of the next day is stored. */
  z.strictObject({ status: z.literal("waiting"), ...fetched }),
  z.strictObject({ status: z.literal("training"), ...fetched }),
  z.strictObject({ status: z.literal("no_race"), ...fetched }),
  z.strictObject({ status: z.literal("not_in_race"), ...fetched }),
  NoData,
  Failed,
]);

/** Each clan's fame, in race order (specs/006-deck-doctor-v2 FR-027). Names only: never a clan's tag. */
const bars = z
  .array(z.strictObject({ name: z.string(), fame: z.int().min(0), own: z.boolean() }))
  .min(1);

export const RaceSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    position: z.int().min(1),
    joint: z.boolean(),
    clans: z.int().min(1),
    bars,
    ...fetched,
  }),
  /** Every clan is on 0 fame. */
  z.strictObject({ status: z.literal("not_moving"), clans: z.int().min(1), bars, ...fetched }),
  z.strictObject({ status: z.literal("no_race"), ...fetched }),
  NoData,
  Failed,
]);

export const TrophiesSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    trophies: z.int().min(0),
    /** Since midnight UK time; null when there is nothing to compare with (FR-007). */
    change: z.int().nullable(),
    ...fetched,
  }),
  NoData,
  Failed,
]);

export const RecordSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    wins: z.int().min(0),
    losses: z.int().min(0),
    draws: z.int().min(0),
    battles: z.int().min(0),
    ...fetched,
  }),
  NoData,
  Failed,
]);

/** One of the owner's battles, without any player (specs/006-deck-doctor-v2 FR-031). */
const LastBattleSchema = z.strictObject({
  time: z.iso.datetime(),
  result: z.enum(["win", "loss", "draw"]),
  ownCrowns: z.int().min(0),
  opponentCrowns: z.int().min(0),
  mode: z.enum(["ladder", "path_of_legends", "war", "other"]),
  /** Null when the game gave none: never 0 in its place. */
  trophyChange: z.int().nullable(),
  opponent: z.discriminatedUnion("status", [
    z.strictObject({ status: z.literal("win_condition"), card: ShownCardSchema }),
    /** No card of the deck is a win condition on the card-role list. */
    z.strictObject({ status: z.literal("none") }),
    /** Not one player with one 8-card deck on each side. */
    z.strictObject({ status: z.literal("not_shown") }),
  ]),
});

export const LastBattlesSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    /** Newest first. */
    battles: z.array(LastBattleSchema).max(5),
    ...fetched,
  }),
  NoData,
  Failed,
]);

const percent = z.int().min(0).max(100);

export const NemesisSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    card: ShownCardSchema,
    lossPercent: percent,
    losses: z.int().min(1),
    battles: z.int().min(6),
    overallLossPercent: percent,
    overallBattles: z.int().min(6),
    ...fetched,
  }),
  z.strictObject({ status: z.literal("name_unavailable"), ...fetched }),
  z.strictObject({
    status: z.literal("none"),
    reason: z.enum(["too_few_battles", "none_above_overall"]),
    ...fetched,
  }),
  NoData,
  Failed,
]);

export const UkRankSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    rank: z.int().min(1),
    clansListed: z.int().min(1),
    /** Since midnight UK time; null when there is nothing to compare with (FR-012). */
    movement: z
      .strictObject({
        direction: z.enum(["up", "down", "same", "new"]),
        places: z.int().min(0),
      })
      .nullable(),
    ...fetched,
  }),
  z.strictObject({ status: z.literal("not_listed"), clansListed: z.int().min(1), ...fetched }),
  NoData,
  Failed,
]);

export const HeadlineSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    title: z.string().min(1).max(200),
    publishedOn: z.iso.date(),
    link: z.url({ protocol: /^https$/, hostname: /^(www\.)?supercell\.com$/ }),
    stale: z.boolean(),
  }),
  NoData,
  Failed,
]);

export const TodaySchema = z.strictObject({
  /** The server's time (UTC). */
  generatedAt: z.iso.datetime(),
  war: WarSchema,
  race: RaceSchema,
  trophies: TrophiesSchema,
  record: RecordSchema,
  lastBattles: LastBattlesSchema,
  nemesis: NemesisSchema,
  ukRank: UkRankSchema,
  headline: HeadlineSchema,
});

export type Today = z.infer<typeof TodaySchema>;
export type PanelName = Exclude<keyof Today, "generatedAt">;
