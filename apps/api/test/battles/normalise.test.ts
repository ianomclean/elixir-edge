import { describe, expect, it } from "vitest";
import {
  MemberNotInBattleError,
  normaliseBattle,
  normaliseForMember,
  normaliseMemberBattle,
  OwnerNotInBattleError,
} from "../../src/battles/normalise";
import { BattleLogSchema, type Battle } from "../../src/ingest/schemas";
import twoV2OpponentViewJson from "../fixtures/battlelog-2v2-opponent-view.json";
import twoV2Json from "../fixtures/battlelog-2v2.json";
import memberBJson from "../fixtures/battlelog-member-b.json";
import memberJson from "../fixtures/battlelog-member.json";
import ownerVsMemberJson from "../fixtures/battlelog-owner-vs-member.json";
import battlelogJson from "../fixtures/battlelog.json";

const OWNER = "#PQL00000";
const log = BattleLogSchema.parse(battlelogJson);
const [twoV2] = BattleLogSchema.parse(twoV2Json);
const [twoV2OpponentView] = BattleLogSchema.parse(twoV2OpponentViewJson);
if (!twoV2 || !twoV2OpponentView) throw new Error("missing 2v2 fixture");

const byType = (type: string): Battle => {
  const battle = log.find((b) => b.type === type);
  if (!battle) throw new Error(`no ${type} battle in the fixture`);
  return battle;
};

/** A copy of a fixture battle with some fields changed. */
const variant = (type: string, change: (b: Battle) => void): Battle => {
  const copy = structuredClone(byType(type));
  change(copy);
  return copy;
};

describe("normaliseBattle: mode class and result for each fixture battle type", () => {
  it.each([
    ["pathOfLegend", "ladder_pol", "win", 1, 0],
    ["trail", "ladder_pol", "win", 1, 0],
    ["riverRacePvP", "war", "loss", 0, 1],
    ["riverRaceDuelColosseum", "war", "win", 2, 1],
    ["riverRaceDuel", "war", "loss", 2, 3],
    ["boatBattle", "war", "loss", 0, 3],
  ])("%s → %s, %s (%i–%i)", (type, modeClass, result, ownerCrowns, opponentCrowns) => {
    const battle = byType(type);
    const { battle: row } = normaliseBattle(battle, OWNER);
    expect(row).toEqual({
      battleTime: battleTimeIso(battle.battleTime),
      type,
      gameModeId: battle.gameMode.id,
      gameModeName: battle.gameMode.name,
      modeClass,
      ownerCrowns,
      opponentCrowns,
      result,
    });
  });
});

describe("normaliseBattle: mode class rules (research.md R9)", () => {
  it.each([
    ["PvP", "Ladder", "ladder_pol"],
    ["PvP", "Ladder_GoldRush", "ladder_pol"],
    ["trail", "Ladder", "ladder_pol"],
    ["PvP", "TeamVsTeam", "other"],
    ["trail", "Trail_Mode", "other"],
    ["pathOfLegend", "Anything", "ladder_pol"],
    ["riverRaceDuel", "CW_Duel_1v1", "war"],
    ["boatBattle", "ClanWar_BoatBattle", "war"],
    ["clanWarWarDay", "ClanWar", "war"],
    ["challenge", "Ladder", "other"],
    ["friendly", "Friendly", "other"],
    ["xriverRace", "Ladder", "other"],
  ])("type %s with game mode %s → %s", (type, name, modeClass) => {
    const battle = variant("trail", (b) => {
      b.type = type;
      b.gameMode = { id: 1, name };
    });
    expect(normaliseBattle(battle, OWNER).battle.modeClass).toBe(modeClass);
  });
});

describe("normaliseBattle: result", () => {
  it("is a draw on equal crowns", () => {
    const battle = variant("trail", (b) => {
      for (const p of [...b.team, ...b.opponent]) p.crowns = 1;
    });
    expect(normaliseBattle(battle, OWNER).battle.result).toBe("draw");
  });

  it("follows boatBattleWon over crowns when it is given", () => {
    const won = variant("boatBattle", (b) => {
      b.boatBattleWon = true;
    });
    expect(normaliseBattle(won, OWNER).battle.result).toBe("win");
  });

  it("is from the owner's point of view when the owner is on the opponent side", () => {
    const swap = (type: string) =>
      variant(type, (b) => {
        [b.team, b.opponent] = [b.opponent, b.team];
        if (b.boatBattleWon !== undefined) b.boatBattleWon = !b.boatBattleWon;
      });
    expect(normaliseBattle(swap("trail"), OWNER).battle).toMatchObject({
      result: "win",
      ownerCrowns: 1,
      opponentCrowns: 0,
    });
    expect(normaliseBattle(swap("boatBattle"), OWNER).battle.result).toBe("loss");
  });

  it("throws when the owner is not in the battle", () => {
    expect(() => normaliseBattle(byType("trail"), "#PQL0000Q")).toThrow(OwnerNotInBattleError);
    const err = new OwnerNotInBattleError();
    expect(err.name).toBe("OwnerNotInBattleError");
    expect(err.message).toBe("The owner's tag is on neither side of the battle");
  });

  it("counts each side's crowns as the most any of its players has", () => {
    const battle = structuredClone(twoV2);
    const [owner, teammate] = battle.team;
    const [first, second] = battle.opponent;
    if (!owner || !teammate || !first || !second) throw new Error("fixture");
    owner.crowns = 0;
    teammate.crowns = 2;
    first.crowns = 0;
    second.crowns = 1;
    expect(normaliseBattle(battle, OWNER).battle).toMatchObject({
      ownerCrowns: 2,
      opponentCrowns: 1,
      result: "win",
    });
  });
});

describe("normaliseBattle: players", () => {
  it("stores the owner and opponent of a 1v1 with tags, trophies and cards", () => {
    const battle = byType("trail");
    const { players, tags } = normaliseBattle(battle, "#pql0000o");
    expect(players.map((p) => [p.role, p.position, p.tag])).toEqual([
      ["owner", 0, "#PQL00000"],
      ["opponent", 0, battle.opponent[0]?.tag],
    ]);
    expect(players[0]).toMatchObject({ startingTrophies: 14092, trophyChange: 30 });
    expect(players[1]).toMatchObject({ startingTrophies: 14093, trophyChange: -30 });
    expect(tags.sort()).toEqual(["#PQL00000", "#PQL0000Y"]);
  });

  it("uses null where trophies are not given", () => {
    const { players } = normaliseBattle(byType("pathOfLegend"), OWNER);
    expect(players[0]).toMatchObject({ startingTrophies: null, trophyChange: 30 });
    expect(players[1]).toMatchObject({ startingTrophies: null, trophyChange: null });
  });

  it("stores each card's id, level, max level, evolution level, slot and deck position", () => {
    const battle = byType("pathOfLegend");
    const { players } = normaliseBattle(battle, OWNER);
    const source = battle.team[0]?.cards ?? [];
    expect(players[0]?.cards).toHaveLength(source.length);
    players[0]?.cards.forEach((card, i) => {
      const from = source[i];
      expect(card).toEqual({
        id: from?.id,
        level: from?.level,
        maxLevel: from?.maxLevel,
        evolutionLevel: from?.evolutionLevel ?? null,
        slot: from?.evolutionLevel === 1 ? "evolution" : from?.evolutionLevel === 2 ? "hero" : null,
        position: i,
      });
    });
    expect(players[0]?.cards.map((c) => c.slot)).toContain("evolution");
  });

  it("maps evolutionLevel 1 to the Evolution slot, 2 to the Hero slot, others to none", () => {
    const battle = variant("trail", (b) => {
      const cards = b.team[0]?.cards ?? [];
      [1, 2, 3, undefined].forEach((level, i) => {
        const card = cards[i];
        if (!card) return;
        if (level === undefined) delete card.evolutionLevel;
        else card.evolutionLevel = level;
      });
    });
    const slots = normaliseBattle(battle, OWNER).players[0]?.cards.slice(0, 4);
    expect(slots?.map((c) => [c.evolutionLevel, c.slot])).toEqual([
      [1, "evolution"],
      [2, "hero"],
      [3, null],
      [null, null],
    ]);
  });

  it("stores a 2v2 as owner, teammate and two opponents, with all four tags (US1 AS 8)", () => {
    const { battle, players, tags } = normaliseBattle(twoV2, OWNER);
    expect(players.map((p) => [p.role, p.position, p.tag])).toEqual([
      ["owner", 0, "#PQL00000"],
      ["teammate", 0, "#PQLY02"],
      ["opponent", 0, "#PQLY0J"],
      ["opponent", 1, "#PQLY0C"],
    ]);
    expect(tags.sort()).toEqual(["#PQL00000", "#PQLY02", "#PQLY0C", "#PQLY0J"]);
    expect(battle.modeClass).toBe("other");
  });

  it("gives the same rows for a 2v2 seen from the opponent's log", () => {
    expect(normaliseBattle(twoV2OpponentView, OWNER)).toEqual(normaliseBattle(twoV2, OWNER));
  });
});

describe("normaliseBattle: only FR-007's fields (US1 AS 7, 8)", () => {
  const all = [...log, twoV2, twoV2OpponentView];
  const names = all.flatMap((b) => [...b.team, ...b.opponent].map((p) => p.name));
  const clans = all.flatMap((b) =>
    [...b.team, ...b.opponent].flatMap((p) => (p.clan ? [p.clan.tag, p.clan.name] : [])),
  );

  it.each(all.map((b) => [b.type, b] as const))("%s stores no name or clan", (_type, battle) => {
    const out = JSON.stringify(normaliseBattle(battle, OWNER));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(out).not.toContain(name);
    for (const clan of clans) expect(out).not.toContain(clan);
    expect(out).not.toMatch(/"name"|"clan"|iconUrls|globalRank|elixirLeaked|HitPoints|support/i);
  });

  it("has exactly the battle and player keys of data-model.md", () => {
    const { battle, players } = normaliseBattle(twoV2, OWNER);
    expect(Object.keys(battle).sort()).toEqual(
      [
        "battleTime",
        "gameModeId",
        "gameModeName",
        "modeClass",
        "opponentCrowns",
        "ownerCrowns",
        "result",
        "type",
      ].sort(),
    );
    for (const p of players) {
      expect(Object.keys(p).sort()).toEqual(
        ["cards", "position", "role", "startingTrophies", "tag", "trophyChange"].sort(),
      );
    }
  });
});

describe("normaliseMemberBattle: a clanmate's battle without the owner (FR-011, research.md R5)", () => {
  const MATE_A = "#PQL00028";
  const MATE_B = "#PQL00029";
  const memberLog = BattleLogSchema.parse(memberJson);
  const [againstStranger, betweenMates, withOwner] = memberLog;
  const [betweenMatesFromB] = BattleLogSchema.parse(memberBJson);
  const [withOwnerFromOwner] = BattleLogSchema.parse(ownerVsMemberJson);
  if (
    !againstStranger ||
    !betweenMates ||
    !withOwner ||
    !betweenMatesFromB ||
    !withOwnerFromOwner
  ) {
    throw new Error("missing member fixtures");
  }

  it("puts the clanmate whose log it is in the member role, the other side as opponents", () => {
    const { players, battle } = normaliseMemberBattle(againstStranger, MATE_A);
    expect(players.map((p) => [p.role, p.position, p.tag])).toEqual([
      ["member", 0, MATE_A],
      ["opponent", 0, "#PQLR00"],
    ]);
    const team = againstStranger.team[0];
    const opponent = againstStranger.opponent[0];
    if (!team || !opponent) throw new Error("no players");
    expect(battle.ownerCrowns).toBe(team.crowns);
    expect(battle.opponentCrowns).toBe(opponent.crowns);
  });

  it("records the result from the member's side", () => {
    const won = structuredClone(againstStranger);
    const [me] = won.team;
    const [them] = won.opponent;
    if (!me || !them) throw new Error("no players");
    me.crowns = 3;
    them.crowns = 1;
    expect(normaliseMemberBattle(won, MATE_A).battle.result).toBe("win");
    const swapped = { ...won, team: won.opponent, opponent: won.team };
    expect(normaliseMemberBattle(swapped, MATE_A).battle.result).toBe("win");
    expect(normaliseMemberBattle(won, "#PQLR00").battle.result).toBe("loss");
  });

  it("keeps the other clanmate's tag in a battle between clanmates", () => {
    const { players } = normaliseMemberBattle(betweenMates, MATE_A);
    expect(players.map((p) => p.tag)).toEqual([MATE_A, MATE_B]);
  });

  it("gives the same battle ID input from either clanmate's log", () => {
    const a = normaliseMemberBattle(betweenMates, MATE_A);
    const b = normaliseMemberBattle(betweenMatesFromB, MATE_B);
    expect([...b.tags].sort()).toEqual([...a.tags].sort());
    expect(b.apiBattleTime).toBe(a.apiBattleTime);
  });

  it("throws when the member is not in the battle", () => {
    expect(() => normaliseMemberBattle(againstStranger, MATE_B)).toThrow(MemberNotInBattleError);
  });

  it("stores no name or clan", () => {
    for (const battle of memberLog) {
      const out = JSON.stringify(normaliseForMember(battle, OWNER, MATE_A));
      expect(out).not.toMatch(/Test Player|Test Clan|"name"|"clan"/);
    }
  });

  describe("normaliseForMember", () => {
    it("normalises a battle with the owner exactly as F1 does from the owner's log (US4 AS 3)", () => {
      expect(normaliseForMember(withOwner, OWNER, MATE_A)).toEqual(
        normaliseBattle(withOwnerFromOwner, OWNER),
      );
    });

    it("uses the member's point of view when the owner did not play", () => {
      expect(normaliseForMember(betweenMates, OWNER, MATE_A)).toEqual(
        normaliseMemberBattle(betweenMates, MATE_A),
      );
    });
  });
});

function battleTimeIso(t: string): string {
  return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}T${t.slice(9, 11)}:${t.slice(11, 13)}:${t.slice(13)}`;
}
