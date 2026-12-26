import { describe, expect, it } from "vitest";
import type { CountedBattle } from "../../src/deck-doctor/records";
import { isWellAbove } from "../../src/deck-doctor/suggestions";
import { deckView, type DoctorData } from "../../src/deck-doctor/views";
import { doctorData, someBattles } from "../support/doctor";
import {
  ARCHERS,
  BALLOON,
  FIREBALL,
  GOLEM,
  HOG,
  LOG,
  MINI_PEKKA,
  MUSKETEER,
  ONE_AIR,
  owned,
  STORED,
  swapped,
} from "../support/doctor-deck";

const WITCH = 26000007;
const LAVA = 26000029;
const BATS = 26000049;
const NOTHING = 26000010;
const key = (deck: number[]) => deck.toSorted((a, b) => a - b).join("-");
/** No gap, so only the other checks can fire: Musketeer and Archers hit air. */
const COMPLETE = swapped([26000000, ARCHERS]);

/** `n` battles with a deck against these cards, of which `losses` were lost. */
const against = (n: number, losses: number, cards: number[] = [], deck = ONE_AIR) =>
  someBattles(n, losses, { deck: key(deck), opponentCards: cards });

function suggestions(
  battles: CountedBattle[],
  deck = ONE_AIR,
  overrides: Partial<DoctorData> = {},
) {
  // Far apart in time, so no battle is part of a losing run unless a test wants one.
  const view = deckView(doctorData(battles, { cards: STORED, ...overrides }), key(deck));
  if (!view) throw new Error("no such deck");
  return view.suggestions;
}
const texts = (...args: Parameters<typeof suggestions>) =>
  suggestions(...args).items.map((s) => s.text);

describe("a gap's suggestion (US6)", () => {
  const seven = [...against(10, 7, [BALLOON]), ...against(10, 3)];

  it("US6 AS1: joins air defence with Balloon, names the swap and links to those battles", () => {
    const { items } = suggestions(seven, ONE_AIR, { owned: [owned(ARCHERS)] });
    expect(items).toEqual([
      {
        text: "Your deck has 1 card that hits air, and you lose 70% to Balloon (n=10) vs 50% overall (n=20). Consider swapping Knight for Archers.",
        evidence: [
          {
            label: "Battles against Balloon",
            claim: `card:${String(BALLOON)}`,
            scope: "deck",
            battles: 10,
          },
          { label: "Battles with this deck", claim: "battles", scope: "deck", battles: 20 },
        ],
      },
    ]);
  });

  it("US6 AS2: names no rate for 3 battles against Balloon", () => {
    const three = [...against(3, 3, [BALLOON]), ...against(17, 7)];
    expect(texts(three, ONE_AIR, { owned: [owned(ARCHERS)] })).toEqual([
      "Your deck has 1 card that hits air (n=20 battles with it). Consider swapping Knight for Archers.",
    ]);
  });

  it("US6 AS3: gives the same text twice", () => {
    expect(texts(seven)).toEqual(texts(structuredClone(seven)));
  });

  it("names the gap without a swap when there is none (FR-016)", () => {
    expect(texts(against(1, 0))).toEqual([
      "Your deck has 1 card that hits air (n=1 battle with it).",
    ]);
  });

  it("says when no card hits air", () => {
    expect(
      texts(against(2, 0, [], swapped([MUSKETEER, NOTHING])), swapped([MUSKETEER, NOTHING]))[0],
    ).toBe("Your deck has no card that hits air (n=2 battles with it).");
  });

  it("joins the flying card furthest above, before any flying archetype", () => {
    const battles = [
      ...against(6, 6, [BATS]),
      ...against(6, 5, [BALLOON]),
      ...against(4, 4, [LAVA]),
      ...against(20, 0),
    ];
    const [first, second] = texts(battles);
    expect(first).toContain("and you lose 100% to unknown card (n=6)");
    expect(second).toContain("when they have Balloon");
  });

  it("joins a flying archetype when no flying card fires", () => {
    const battles = [...against(4, 4, [LAVA]), ...against(16, 0)];
    const { items } = suggestions(battles);
    expect(items).toHaveLength(1);
    expect(items[0]?.text).toContain("and you lose 100% to unknown card (n=4) vs 20% overall");
    expect(items[0]?.evidence[0]?.claim).toBe(`archetype:${String(LAVA)}`);
  });

  it("does not join a threat that doesn't fly", () => {
    expect(texts([...against(6, 6, [WITCH]), ...against(6, 0)])).toEqual([
      expect.stringMatching(/^Your deck has 1 card that hits air \(n=12/),
      expect.stringMatching(/^You lose 100% when they have unknown card \(n=6\)/),
    ]);
  });

  it("puts gaps in FR-010's order, and never names a missing building", () => {
    const bare = [26000000, 26000002, NOTHING, 26000011, 26000013, 26000020, 26000025, 26000027];
    expect(texts(against(1, 0, [], bare), bare)).toEqual([
      "Your deck has no card that hits air (n=1 battle with it).",
      "Your deck has no small spell (n=1 battle with it).",
      "Your deck has no big spell or second spell (n=1 battle with it).",
    ]);
    const spells = swapped([MINI_PEKKA, NOTHING], [HOG, 26000013], [26000000, ARCHERS]);
    expect(texts(against(1, 0, [], spells), spells)).toEqual([
      "Your deck has no win condition (n=1 battle with it).",
      "Your deck has no tank killer (n=1 battle with it).",
    ]);
  });

  it("reports no gap in a deck with an unclassified card (FR-015)", () => {
    const deck = swapped([FIREBALL, 26999999], [LOG, NOTHING]);
    expect(texts(against(3, 0, [], deck), deck)).toEqual([]);
  });
});

describe("the other checks", () => {
  const complete = (n: number, losses: number, cards: number[] = []) =>
    against(n, losses, cards, COMPLETE);

  it("isWellAbove: exactly 10 points fires, just below doesn't, before rounding", () => {
    expect(isWellAbove({ battles: 10, losses: 6 }, { battles: 20, losses: 10 })).toBe(true);
    expect(isWellAbove({ battles: 100, losses: 60 }, { battles: 1000, losses: 501 })).toBe(false);
    expect(isWellAbove({ battles: 10, losses: 10 }, { battles: 20, losses: 20 })).toBe(false);
  });

  it("names a card 10 or more points above, and not one below that", () => {
    // 6 of 10 against 50% overall fires; 5 of 9 (56%) doesn't.
    expect(texts([...complete(10, 6, [WITCH]), ...complete(10, 4)], COMPLETE)).toEqual([
      "You lose 60% when they have unknown card (n=10) vs 50% overall (n=20). Consider keeping your best answer to it in hand.",
    ]);
    expect(texts([...complete(9, 5, [WITCH]), ...complete(9, 4)], COMPLETE)).toEqual([]);
  });

  it("names an archetype from 4 battles, and a group with no listed win condition", () => {
    const { items } = suggestions(
      [...complete(4, 4, [GOLEM]), ...complete(16, 2, [HOG])],
      COMPLETE,
    );
    expect(items).toEqual([
      {
        text: "You lose 100% against Golem decks (n=4) vs 30% overall (n=20). Consider what in your deck answers them.",
        evidence: [
          {
            label: "Battles against Golem",
            claim: `archetype:${String(GOLEM)}`,
            scope: "deck",
            battles: 4,
          },
          expect.objectContaining({ claim: "battles", battles: 20 }),
        ],
      },
    ]);
    const none = suggestions([...complete(4, 4), ...complete(16, 0, [HOG])], COMPLETE).items;
    expect(none[0]?.text).toContain("against decks with no listed win condition (n=4)");
    expect(none[0]?.evidence[0]?.claim).toBe("archetype:none");
  });

  it("counts a draw against neither a card nor an archetype", () => {
    // 4 draws are 0% lost, although they are 0% won too.
    const battles = [
      ...someBattles(4, 0, { deck: key(COMPLETE), opponentCards: [GOLEM] }, 4),
      ...complete(16, 0, [HOG]),
    ];
    expect(texts(battles, COMPLETE)).toEqual([]);
  });

  it("names a win condition once, as a card, when both checks fire (research R6)", () => {
    const names = texts([...complete(6, 6, [GOLEM]), ...complete(6, 0, [HOG])], COMPLETE);
    expect(names).toEqual([expect.stringMatching(/^You lose 100% when they have Golem \(n=6\)/)]);
  });

  it("names an average of 1 level below or more, from 10 battles", () => {
    const level = (n: number, levelGap: number) =>
      texts(someBattles(n, 0, { deck: key(COMPLETE), levelGap }), COMPLETE);
    expect(level(10, -8)).toEqual([
      "Your cards are on average 1.0 levels below your opponents' (n=10). Consider upgrading this deck before changing it.",
    ]);
    expect(level(10, -7)).toEqual([]);
    expect(level(9, -8)).toEqual([]);
    expect(level(10, 8)).toEqual([]);
  });

  describe("elixir", () => {
    // Archers 3, Goblins 2, Musketeer 4, Mini P.E.K.K.A 4, Hog 4, Cannon 3, Fireball 4, Log 2: 3.25.
    const sample = (averageElixir: number, sampledAt = "2026-12-10T07:15:00.000Z") => ({
      sample: { sampledAt, counts: [{ cardId: HOG, decks: 12, averageElixir }] },
    });
    const elixir = (...args: Parameters<typeof sample>) =>
      texts(complete(3, 0), COMPLETE, sample(...args));

    it("names a difference of 0.5 or more either way", () => {
      expect(elixir(3.75)).toEqual([
        "Your deck averages 3.3 elixir (n=3), and top players' Hog Rider decks average 3.8 (n=12 top-player decks). Consider a heavier card.",
      ]);
      expect(elixir(2.75)[0]).toContain("Consider a lighter card.");
      expect(elixir(3.74)).toEqual([]);
      expect(elixir(2.76)).toEqual([]);
    });

    it("isn't fooled by adding decimals up", () => {
      expect(elixir(3.7499999999999996)).toHaveLength(1);
    });

    it("says when the sample is out of date (FR-021)", () => {
      expect(elixir(3.75, "2026-12-01T07:15:00.000Z")[0]).toContain("decks, out of date)");
    });

    it("needs a sampled deck with the win condition", () => {
      const other = { sampledAt: "2026-12-10T07:15:00.000Z", counts: [] };
      expect(texts(complete(3, 0), COMPLETE, { sample: other })).toEqual([]);
    });
  });

  describe("a losing run", () => {
    /** Runs of 4 losses and then `last`, a day apart, 5 minutes between battles. */
    const runs = (n: number, last: "win" | "loss") =>
      Array.from({ length: n }, (_, run) =>
        Array.from({ length: 5 }, (_, i) =>
          someBattles(1, i < 4 || last === "loss" ? 1 : 0, {
            deck: key(COMPLETE),
            opponentCards: [HOG],
            time: new Date(Date.UTC(2026, 5, 1 + run, 12, i * 5)).toISOString(),
          }),
        ).flat(),
      ).flat();
    it("names a loss rate 10 or more points above, over all decks", () => {
      const { items } = suggestions([...runs(3, "loss"), ...complete(15, 0, [HOG])], COMPLETE);
      expect(items).toEqual([
        {
          text: "With any deck, you lose 100% straight after 3 or more losses in a row (n=6) vs 50% overall (n=30). Consider a break after a losing run.",
          evidence: [
            { label: "Battles after a losing run", claim: "tilt", scope: "all", battles: 6 },
            { label: "Every battle, with any deck", claim: "time", scope: "all", battles: 30 },
          ],
        },
      ]);
    });

    it("names none below that, or below its minimum of 5", () => {
      // 4 of 8 lost after a run, 16 of 32 overall.
      const even = [...runs(4, "win"), ...complete(12, 0, [HOG])];
      expect(texts(even, COMPLETE)).toEqual([]);
      const few = [...runs(2, "loss"), ...complete(15, 0, [HOG])];
      expect(texts(few, COMPLETE)).toEqual([]);
    });
  });
});

describe("the three shown (FR-013)", () => {
  it("US6 AS4: are the first in order when five checks fire", () => {
    // Air defence, a card, an archetype, levels and elixir.
    const battles = [
      ...against(6, 6, [WITCH, HOG]),
      ...against(4, 4, [GOLEM, HOG]),
      ...against(10, 0, [HOG]),
    ].map((b) => ({ ...b, levelGap: -16 }));
    const sample = {
      sampledAt: "2026-12-10T07:15:00.000Z",
      counts: [{ cardId: HOG, decks: 12, averageElixir: 5 }],
    };
    expect(texts(battles, ONE_AIR, { sample })).toEqual([
      expect.stringMatching(/^Your deck has 1 card that hits air/),
      expect.stringMatching(/^You lose 100% when they have unknown card/),
      expect.stringMatching(/^You lose 100% against Golem decks/),
    ]);
    const rest = texts(
      battles.map((b) => ({ ...b, deck: key(COMPLETE), opponentCards: [HOG] })),
      COMPLETE,
      { sample },
    );
    expect(rest).toEqual([
      expect.stringMatching(/^Your cards are on average 2.0 levels below/),
      expect.stringMatching(/^Your deck averages/),
    ]);
  });

  it("US6 AS5: are none when no check fires, with how many battles were checked", () => {
    expect(suggestions(against(7, 3, [HOG], COMPLETE), COMPLETE)).toEqual({
      battles: 7,
      claim: "battles",
      items: [],
    });
  });
});
