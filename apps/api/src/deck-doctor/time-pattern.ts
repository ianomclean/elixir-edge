// When the owner wins and loses: by UK hour, by length of session, and straight after a losing run
// (specs/004-deck-doctor FR-012). Pure. Every battle the owner played counts (FR-004).
import { winRate, type WinRate } from "./decks";
import type { LossRate } from "./loss-rates";
import type { PlayedBattle } from "./records";
import { MIN_TIME_BATTLES, MIN_TIME_RATE_BATTLES, tooFew, type TooFew } from "./samples";

/** A session ends when this much time passes between two battle times. */
const SESSION_GAP_MS = 30 * 60_000;
/** Losses in a row before a battle counts as played on tilt. */
const LOSING_RUN = 3;

/** 1 to 3, 4 to 6, and 7 or more battles. */
export type SessionLength = "short" | "medium" | "long";
export const SESSION_LENGTHS: readonly SessionLength[] = ["short", "medium", "long"];

/** The last Sunday of a 31-day month, as an ISO date. */
function lastSunday(year: string, month: "03" | "10"): string {
  const day = 31 - new Date(`${year}-${month}-31T00:00:00.000Z`).getUTCDay();
  return `${year}-${month}-${String(day)}`;
}

const summers = new Map<string, readonly [from: string, to: string]>();
function summerOf(year: string): readonly [string, string] {
  let summer = summers.get(year);
  if (!summer) {
    const change = (month: "03" | "10") => `${lastSunday(year, month)}T01:00:00.000Z`;
    summer = [change("03"), change("10")];
    summers.set(year, summer);
  }
  return summer;
}

/**
 * The hour a UK clock shows at a UTC time, by the rule for British Summer Time: `Intl` is too slow for
 * every battle (research.md R10). ISO times compare as text.
 */
export function ukHour(time: string): number {
  const [from, to] = summerOf(time.slice(0, 4));
  const hour = Number(time.slice(11, 13));
  return time >= from && time < to ? (hour + 1) % 24 : hour;
}

export interface TimedBattle {
  battle: PlayedBattle;
  hour: number;
  session: SessionLength;
  /** Played straight after 3 or more losses in a row in the same session. */
  tilt: boolean;
}

const lengthOf = (battles: number): SessionLength =>
  battles <= 3 ? "short" : battles <= 6 ? "medium" : "long";

/** Works out each battle's hour, session and losing run. Newest first, in and out. */
export function timeBattles(played: readonly PlayedBattle[]): TimedBattle[] {
  const sessions: PlayedBattle[][] = [];
  let last = -Infinity;
  for (const battle of played.toReversed()) {
    const at = Date.parse(battle.time);
    const current = sessions.at(-1);
    if (current && at - last < SESSION_GAP_MS) current.push(battle);
    else sessions.push([battle]);
    last = at;
  }
  return sessions
    .flatMap((battles) => {
      const session = lengthOf(battles.length);
      let losses = 0;
      return battles.map((battle): TimedBattle => {
        const tilt = losses >= LOSING_RUN;
        losses = battle.result === "loss" ? losses + 1 : 0;
        return { battle, hour: ukHour(battle.time), session, tilt };
      });
    })
    .reverse();
}

/** A rate, or how many more battles it needs (FR-006). */
type Rate<T> = { status: "ok"; rate: T } | TooFew;

export type TimePattern =
  | {
      status: "ok";
      battles: number;
      /** Only hours with a battle, in the order of the day. */
      hours: (Rate<WinRate> & { hour: number })[];
      sessions: (Rate<WinRate> & { session: SessionLength })[];
      overall: LossRate;
      tilt: Rate<LossRate>;
    }
  | TooFew;

function rateOf<T extends { battles: number }>(rate: T): Rate<T> {
  return rate.battles >= MIN_TIME_RATE_BATTLES
    ? { status: "ok", rate }
    : tooFew(rate.battles, MIN_TIME_RATE_BATTLES);
}

const lossRate = (battles: readonly PlayedBattle[]): LossRate => ({
  battles: battles.length,
  losses: battles.filter((b) => b.result === "loss").length,
});

export function findTimePattern(played: readonly PlayedBattle[]): TimePattern {
  if (played.length < MIN_TIME_BATTLES) return tooFew(played.length, MIN_TIME_BATTLES);
  const timed = timeBattles(played);
  const those = (keep: (battle: TimedBattle) => boolean) => timed.filter(keep).map((t) => t.battle);
  const hours = [...new Set(timed.map((t) => t.hour))].sort((a, b) => a - b);
  return {
    status: "ok",
    battles: played.length,
    hours: hours.map((hour) => ({ hour, ...rateOf(winRate(those((t) => t.hour === hour))) })),
    sessions: SESSION_LENGTHS.map((session) => ({
      session,
      ...rateOf(winRate(those((t) => t.session === session))),
    })),
    overall: lossRate(played),
    tilt: rateOf(lossRate(those((t) => t.tilt))),
  };
}
