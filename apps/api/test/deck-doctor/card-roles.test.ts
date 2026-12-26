import { describe, expect, it } from "vitest";
import battlelog from "../fixtures/battlelog.json?raw";
import {
  CARD_ROLES,
  hasRole,
  isClassified,
  WIN_CONDITIONS,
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

  it("never gives one spell two sizes, or a spell a troop's role", () => {
    for (const { name, roles } of CARD_ROLES.values()) {
      const spell = roles.filter((r) => r === "smallSpell" || r === "bigSpell");
      expect(spell.length, name).toBeLessThanOrEqual(1);
      if (spell.length > 0) expect(roles, name).toHaveLength(1);
    }
  });

  it("makes only buildings buildings, and only troops fly", () => {
    for (const [id, { name, roles }] of CARD_ROLES) {
      if (roles.includes("building")) expect(Math.floor(id / 1_000_000), name).toBe(27);
      if (roles.includes("flies")) expect(Math.floor(id / 1_000_000), name).toBe(26);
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

  it("lists the win conditions' IDs", () => {
    expect(WIN_CONDITIONS).toContain(26000021);
    expect(WIN_CONDITIONS).not.toContain(26000014);
    expect(WIN_CONDITIONS).toHaveLength(
      [...CARD_ROLES.values()].filter((c) => c.roles.includes("winCondition")).length,
    );
  });
});
