// A validated battle → the rows FR-007 allows (research.md R9). Pure: no I/O, no key. Names, clans
// and every field FR-007 doesn't list are never copied.
import { z } from "zod";
import { normaliseTag } from "../ingest/client";
import type { Battle } from "../ingest/schemas";
import { battleTimeToIso } from "./battle-id";

export type ModeClass = "ladder_pol" | "war" | "other";
export type Result = "win" | "loss" | "draw";
export type Role = "owner" | "teammate" | "opponent";

/** One card as stored in battle_player.cards and profile_snapshot.current_deck. */
export const StoredCardSchema = z.strictObject({
  id: z.number().int(),
  level: z.number().int(),
  maxLevel: z.number().int(),
  evolutionLevel: z.number().int().nullable(),
  slot: z.enum(["evolution", "hero"]).nullable(),
  position: z.number().int().min(0),
});
export type StoredCard = z.infer<typeof StoredCardSchema>;

/** The battle row without its ID and stored time, which the store adds. */
export interface BattleFields {
  battleTime: string;
  type: string;
  gameModeId: number;
  gameModeName: string;
  modeClass: ModeClass;
  ownerCrowns: number;
  opponentCrowns: number;
  result: Result;
}

export interface PlayerFields {
  role: Role;
  position: number;
  tag: string;
  startingTrophies: number | null;
  trophyChange: number | null;
  cards: StoredCard[];
}

export interface NormalisedBattle {
  battle: BattleFields;
  players: PlayerFields[];
  /** Every player's normalised tag, for the battle ID. */
  tags: string[];
  /** The API battle time, for the battle ID. */
  apiBattleTime: string;
}

export class OwnerNotInBattleError extends Error {
  constructor() {
    super("The owner's tag is on neither side of the battle");
    this.name = "OwnerNotInBattleError";
  }
}

type Side = Battle["team"];
type ApiCard = Side[number]["cards"][number];

/** Path of Legends, or ladder (PvP or trail in a Ladder mode) → ladder_pol; war; else other. */
export function modeClassOf(type: string, gameModeName: string): ModeClass {
  if (type === "pathOfLegend") return "ladder_pol";
  if ((type === "PvP" || type === "trail") && gameModeName.startsWith("Ladder")) {
    return "ladder_pol";
  }
  if (/^(riverRace|boatBattle|clanWar)/.test(type)) return "war";
  return "other";
}

/** evolutionLevel 1 is the Evolution slot and 2 the Hero slot (inferred from the spike, R9). */
export function slotOf(evolutionLevel: number | undefined): StoredCard["slot"] {
  if (evolutionLevel === 1) return "evolution";
  if (evolutionLevel === 2) return "hero";
  return null;
}

/** A deck as stored: each card with its level, slot and deck position. */
export function toStoredCards(cards: readonly ApiCard[]): StoredCard[] {
  return cards.map((card, position) =>
    StoredCardSchema.parse({
      id: card.id,
      level: card.level,
      maxLevel: card.maxLevel,
      evolutionLevel: card.evolutionLevel ?? null,
      slot: slotOf(card.evolutionLevel),
      position,
    }),
  );
}

const crownsOf = (side: Side) => Math.max(...side.map((p) => p.crowns));

function resultOf(battle: Battle, ownerOnTeam: boolean, own: number, other: number): Result {
  if (typeof battle.boatBattleWon === "boolean") {
    // boatBattleWon is from the point of view of the log's `team` side.
    return battle.boatBattleWon === ownerOnTeam ? "win" : "loss";
  }
  if (own > other) return "win";
  if (own < other) return "loss";
  return "draw";
}

function playerRow(player: Side[number], role: Role, position: number): PlayerFields {
  return {
    role,
    position,
    tag: normaliseTag(player.tag),
    startingTrophies: player.startingTrophies ?? null,
    trophyChange: player.trophyChange ?? null,
    cards: toStoredCards(player.cards),
  };
}

/** The rows for one validated battle, from the point of view of `ownerTag`. */
export function normaliseBattle(battle: Battle, ownerTag: string): NormalisedBattle {
  const owner = normaliseTag(ownerTag);
  const isOwner = (p: Side[number]) => normaliseTag(p.tag) === owner;
  const ownerOnTeam = battle.team.some(isOwner);
  if (!ownerOnTeam && !battle.opponent.some(isOwner)) throw new OwnerNotInBattleError();
  const [ownSide, otherSide] = ownerOnTeam
    ? [battle.team, battle.opponent]
    : [battle.opponent, battle.team];

  const ownerPlayer = ownSide.find(isOwner);
  if (!ownerPlayer) throw new OwnerNotInBattleError();
  const players: PlayerFields[] = [
    playerRow(ownerPlayer, "owner", 0),
    ...ownSide.filter((p) => !isOwner(p)).map((p, i) => playerRow(p, "teammate", i)),
    ...otherSide.map((p, i) => playerRow(p, "opponent", i)),
  ];

  const ownerCrowns = crownsOf(ownSide);
  const opponentCrowns = crownsOf(otherSide);
  return {
    battle: {
      battleTime: battleTimeToIso(battle.battleTime),
      type: battle.type,
      gameModeId: battle.gameMode.id,
      gameModeName: battle.gameMode.name,
      modeClass: modeClassOf(battle.type, battle.gameMode.name),
      ownerCrowns,
      opponentCrowns,
      result: resultOf(battle, ownerOnTeam, ownerCrowns, opponentCrowns),
    },
    players,
    tags: players.map((p) => p.tag),
    apiBattleTime: battle.battleTime,
  };
}
