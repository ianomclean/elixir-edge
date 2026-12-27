import { describe, expect, it } from "vitest";
import battlelog from "../fixtures/battlelog.json?raw";
import cardList from "../fixtures/cards.json";
import productionCards from "../fixtures/production-cards.json";
import {
  CARD_ROLES,
  hasRole,
  isClassified,
  notClassified,
  WIN_CONDITIONS,
  type CardRole,
} from "../../src/deck-doctor/card-roles";

const byName = (name: string) => {
  const entry = [...CARD_ROLES].find(([, card]) => card.name === name);
  if (!entry) throw new Error(`${name} is not on the list`);
  return { id: entry[0], roles: entry[1].roles };
};

describe("the card-role list (FR-014)", () => {
  it("lists each card once, by ID and by name", () => {
    const names = [...CARD_ROLES.values()].map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    expect(CARD_ROLES.size).toBeGreaterThan(100);
  });

  it("gives every card an ID of its kind: troop, building or spell", () => {
    for (const id of CARD_ROLES.keys()) expect([26, 27, 28]).toContain(Math.floor(id / 1_000_000));
  });

  it("has the cards the playbook and spec name", () => {
    for (const name of ["Hog Rider", "Golem", "X-Bow", "Balloon"]) {
      expect(byName(name).roles).toContain("winCondition");
    }
    expect(byName("Musketeer").roles).toEqual(["hitsAir"]);
    expect(byName("Balloon").roles).toEqual(["winCondition", "flies"]);
    expect(byName("Valkyrie").roles).toEqual([]);
    expect(byName("Zap").roles).toEqual(["smallSpell"]);
    expect(byName("Fireball").roles).toEqual(["bigSpell"]);
    expect(byName("Cannon").roles).toEqual(["building"]);
    expect(byName("Inferno Tower").roles).toEqual(["hitsAir", "building", "tankKiller"]);
    expect(byName("P.E.K.K.A").roles).toEqual(["tankKiller"]);
  });

  it("gives no spell role to Freeze and Rage, whose damage is incidental (FR-014)", () => {
    expect(byName("Freeze").roles).toEqual([]);
    expect(byName("Rage").roles).toEqual([]);
  });

  // The damage behind each is in specs/004-deck-doctor/research.md R5.
  it("calls a spell small or big only by what its damage kills (FR-014)", () => {
    const spells = (role: CardRole) =>
      [...CARD_ROLES.values()].filter(({ roles }) => roles.includes(role)).map((c) => c.name);
    expect(spells("smallSpell").toSorted()).toEqual([
      "Arrows",
      "Barbarian Barrel",
      "Earthquake",
      "Giant Snowball",
      "Goblin Curse",
      "Royal Delivery",
      "The Log",
      "Tornado",
      "Vines",
      "Zap",
    ]);
    expect(spells("bigSpell").toSorted()).toEqual([
      "Fireball",
      "Lightning",
      "Poison",
      "Rocket",
      "Void",
    ]);
  });

  it("never gives one spell two sizes, or a spell a troop's role", () => {
    for (const { name, roles } of CARD_ROLES.values()) {
      const spell = roles.filter((r) => r === "smallSpell" || r === "bigSpell");
      expect(spell.length, name).toBeLessThanOrEqual(1);
      if (spell.length > 0) expect(roles, name).toHaveLength(1);
    }
  });

  // specs/006-deck-doctor-v2 FR-015. Names in the order of the alphabet.
  it("calls a card a swarm when it deploys 3 or more units at once, or keeps spawning them", () => {
    const swarms = [...CARD_ROLES.values()].filter(({ roles }) => roles.includes("swarm"));
    expect(swarms.map((c) => c.name).toSorted()).toEqual([
      "Barbarian Hut",
      "Barbarians",
      "Bats",
      "Furnace",
      "Goblin Barrel",
      "Goblin Drill",
      "Goblin Gang",
      "Goblin Hut",
      "Goblins",
      "Graveyard",
      "Guards",
      "Minion Horde",
      "Minions",
      "Night Witch",
      "Rascals",
      "Royal Hogs",
      "Royal Recruits",
      "Skeleton Army",
      "Skeletons",
      "Spear Goblins",
      "Three Musketeers",
      "Tombstone",
      "Witch",
      "Zappies",
    ]);
  });

  it("calls no card a swarm for 2 units, or for units made once on death or by an ability", () => {
    for (const name of ["Archers", "Wall Breakers", "Skeleton Dragons", "Elite Barbarians"]) {
      expect(byName(name).roles, name).not.toContain("swarm");
    }
    for (const name of ["Lava Hound", "Skeleton Barrel", "Goblin Cage", "Skeleton King"]) {
      expect(byName(name).roles, name).not.toContain("swarm");
    }
  });

  it("makes only buildings buildings, and only troops fly", () => {
    // Spirit Empress is a troop with a spell's ID.
    const troops = [28000025];
    for (const [id, { name, roles }] of CARD_ROLES) {
      if (roles.includes("building")) expect(Math.floor(id / 1_000_000), name).toBe(27);
      if (roles.includes("flies") && !troops.includes(id)) {
        expect(Math.floor(id / 1_000_000), name).toBe(26);
      }
    }
  });

  // production-cards.json is every card in production's card table on 27 December 2026. After a new
  // card comes out, add it there and to the list (docs/runbooks/deck-doctor.md).
  it("has every card in the card fixtures, under the same name (FR-015)", () => {
    const cards = [...productionCards, ...cardList.items];
    expect(productionCards.length).toBeGreaterThan(120);
    expect(notClassified(cards).map((c) => c.name)).toEqual([]);
    for (const { id, name } of cards) expect(CARD_ROLES.get(id)?.name).toBe(name);
  });

  it("follows the drafting rules for cards released since October 2023", () => {
    const roles = {
      "Little Prince": ["hitsAir"],
      "Goblin Demolisher": [],
      "Goblin Machine": ["hitsAir"],
      "Suspicious Bush": [],
      Goblinstein: ["winCondition", "hitsAir"],
      "Rune Giant": [],
      Berserker: [],
      "Boss Bandit": [],
      Ronin: ["tankKiller"],
      "Minion Giant": ["winCondition", "flies"],
      "Barbarian King": ["tankKiller"],
      Void: ["bigSpell"],
      "Goblin Curse": ["smallSpell"],
      "Spirit Empress": ["hitsAir", "flies"],
      Vines: ["smallSpell"],
    };
    for (const [name, expected] of Object.entries(roles)) {
      expect(byName(name).roles, name).toEqual(expected);
    }
  });

  it("agrees with the recorded fixtures on every card it shares with them", () => {
    const cards = [...battlelog.matchAll(/"name": "([^"]+)",\s*"id": (\d+)/g)];
    expect(cards.length).toBeGreaterThan(20);
    for (const [, name, id] of cards) {
      const listed = CARD_ROLES.get(Number(id));
      if (listed) expect(listed.name).toBe(name);
    }
  });
});

describe("looking a card up", () => {
  it("knows a card's roles", () => {
    expect(hasRole(26000021, "winCondition")).toBe(true);
    expect(hasRole(26000021, "hitsAir")).toBe(false);
  });

  it("tells a card with no role from one not on the list (FR-015)", () => {
    expect(isClassified(26000011)).toBe(true);
    expect(isClassified(99000000)).toBe(false);
    expect(hasRole(99000000, "hitsAir")).toBe(false);
  });

  it("gives the cards not on the list, by ID (FR-015)", () => {
    const cards = [
      { id: 26999999, name: "Newer" },
      { id: 26000000, name: "Knight" },
      { id: 26999998, name: "New" },
    ];
    expect(notClassified(cards)).toEqual([
      { id: 26999998, name: "New" },
      { id: 26999999, name: "Newer" },
    ]);
  });

  it("lists the win conditions' IDs", () => {
    expect(WIN_CONDITIONS).toContain(26000021);
    expect(WIN_CONDITIONS).not.toContain(26000014);
    expect(WIN_CONDITIONS).toHaveLength(
      [...CARD_ROLES.values()].filter((c) => c.roles.includes("winCondition")).length,
    );
  });
});
