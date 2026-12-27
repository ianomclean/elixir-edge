// Whether the owner's cards were a lower or higher level than the opponent's (specs/004-deck-doctor
// FR-011, research.md R4). Pure. Gaps are whole eighths of a level, so nothing is rounded before it
// is compared.
import type { CountedBattle } from "./records";
import { MIN_LEVEL_BATTLES, tooFew, type TooFew } from "./samples";

const CARDS = 8;
/** 0.5 of an average level. */
const HALF_LEVEL = CARDS / 2;

export type LevelGroup = "under" | "even" | "over";
const GROUPS: readonly LevelGroup[] = ["under", "even", "over"];

export function levelGroup({ levelGap }: Pick<CountedBattle, "levelGap">): LevelGroup {
  if (levelGap <= -HALF_LEVEL) return "under";
  return levelGap >= HALF_LEVEL ? "over" : "even";
}

export interface LevelRecord {
  group: LevelGroup;
  wins: number;
  losses: number;
  draws: number;
  battles: number;
}

export type Levels =
  | {
      status: "ok";
      battles: number;
      /** In eighths of a level, over all the battles. Below 0: the owner's cards are lower. */
      totalGap: number;
      groups: LevelRecord[];
    }
  | TooFew;

export function compareLevels(battles: readonly CountedBattle[]): Levels {
  if (battles.length < MIN_LEVEL_BATTLES) return tooFew(battles.length, MIN_LEVEL_BATTLES);
  return {
    status: "ok",
    battles: battles.length,
    totalGap: battles.reduce((sum, b) => sum + b.levelGap, 0),
    groups: GROUPS.map((group) => {
      const own = battles.filter((b) => levelGroup(b) === group);
      const count = (result: CountedBattle["result"]) =>
        own.filter((b) => b.result === result).length;
      return {
        group,
        wins: count("win"),
        losses: count("loss"),
        draws: count("draw"),
        battles: own.length,
      };
    }),
  };
}

/** The average level difference, for showing only. */
export const averageGap = (totalGap: number, battles: number): number =>
  totalGap / (CARDS * battles);
