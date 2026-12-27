// Up to three suggestions for a deck (specs/004-deck-doctor FR-013, research.md R6). Fixed templates
// filled with figures from the other checks: no AI writes, chooses or rewords them, so the same data
// always gives the same text. Pure.
import { isAgainst, rateArchetypes, type Archetype } from "./archetypes";
import { hasRole } from "./card-roles";
import type { Coverage } from "./coverage";
import { averageGap, compareLevels } from "./levels";
import { compareRates, lossPercent, lossRate, rateCards, type LossRate } from "./loss-rates";
import type { CountedBattle } from "./records";
import { findSwap, type Gap, type OwnedCard } from "./swap";
import type { TimePattern } from "./time-pattern";
import type { WinConditionCount } from "./top-decks";

/** The battles behind one figure of a suggestion (FR-023). */
export interface Evidence {
  label: string;
  claim: string;
  /** Whether the claim is about this deck, or about every deck. */
  scope: "deck" | "all";
  battles: number;
}

export interface Suggestion {
  text: string;
  evidence: Evidence[];
}

export interface Checks {
  /** The deck's card IDs. */
  deck: readonly number[];
  /** The deck's battles. */
  battles: readonly CountedBattle[];
  coverage: readonly Coverage[];
  /** The deck's average elixir. */
  elixir: number | null;
  /** The latest top-deck sample. */
  topDecks: readonly WinConditionCount[];
  topDecksOutOfDate: boolean;
  /** Over all decks: a losing run has no deck of its own. */
  time: TimePattern;
  owned: readonly OwnedCard[];
  nameOf: (id: number) => string;
  /** Null when the card's name or cost isn't stored. */
  costOf: (id: number) => number | null;
}

const MAX_SUGGESTIONS = 3;
/** Half an elixir, less what adding decimals up may lose. */
const ELIXIR_APART = 0.5 - 1e-9;

/** 10 or more percentage points above, in whole numbers: decided before rounding. */
export const isWellAbove = (rate: LossRate, overall: LossRate): boolean =>
  10 * (rate.losses * overall.battles - overall.losses * rate.battles) >=
  rate.battles * overall.battles;

const n = (battles: number) => `(n=${String(battles)})`;
const lossText = (rate: LossRate) => `${String(lossPercent(rate))}%`;

const GAP_TEXT: Record<Gap, string> = {
  hitsAir: "no card that hits air",
  smallSpell: "no small spell",
  secondSpell: "no big spell or second spell",
  winCondition: "no win condition",
  tankKiller: "no tank killer",
};

/** A card or archetype the owner loses to 10 or more points more often than overall. */
interface Threat {
  id: Archetype;
  rate: LossRate;
  kind: "card" | "archetype";
}

/** Cards, then archetypes, each the largest difference first. A win condition counts once. */
function findThreats(battles: readonly CountedBattle[], overall: LossRate): Threat[] {
  const cards = rateCards(battles)
    .judged.filter(({ card }) => isWellAbove(card, overall))
    .map(({ cardId, card }): Threat => ({ id: cardId, rate: card, kind: "card" }));
  const listed = new Set(cards.map((t) => t.id));
  const archetypes = rateArchetypes(battles)
    .judged.map(({ archetype }): Threat => {
      const rate = lossRate(battles.filter((b) => isAgainst(b, archetype)));
      return { id: archetype, rate, kind: "archetype" };
    })
    .filter(({ id, rate }) => !listed.has(id) && isWellAbove(rate, overall))
    .sort(
      (a, b) =>
        compareRates(b.rate, a.rate) ||
        b.rate.battles - a.rate.battles ||
        (a.id ?? Infinity) - (b.id ?? Infinity),
    );
  return [...cards, ...archetypes];
}

export function suggest(checks: Checks): Suggestion[] {
  const { battles, nameOf } = checks;
  const overall = lossRate(battles);
  const threats = findThreats(battles, overall);

  const withDeck: Evidence = {
    label: "Battles with this deck",
    claim: "battles",
    scope: "deck",
    battles: overall.battles,
  };
  const threatName = ({ id }: Threat) =>
    id === null ? "decks with no listed win condition" : nameOf(id);
  const against = (threat: Threat): Evidence => ({
    label: `Battles against ${threatName(threat)}`,
    claim: `${threat.kind}:${threat.id === null ? "none" : String(threat.id)}`,
    scope: "deck",
    battles: threat.rate.battles,
  });
  const versusOverall = `vs ${lossText(overall)} overall ${n(overall.battles)}`;

  function gapSuggestion({ item, have }: Coverage & { item: Gap }): Suggestion {
    const has = `Your deck has ${item === "hitsAir" && have === 1 ? "1 card that hits air" : GAP_TEXT[item]}`;
    const swap = findSwap(item, checks.deck, checks.owned, checks.costOf);
    const advice = swap ? ` Consider swapping ${nameOf(swap.remove)} for ${nameOf(swap.add)}.` : "";
    const flying =
      item === "hitsAir" ? threats.findIndex((t) => t.id !== null && hasRole(t.id, "flies")) : -1;
    const [threat] = flying < 0 ? [] : threats.splice(flying, 1);
    if (!threat) {
      return {
        text: `${has} (n=${String(overall.battles)} ${overall.battles === 1 ? "battle" : "battles"} with it).${advice}`,
        evidence: [withDeck],
      };
    }
    return {
      text: `${has}, and you lose ${lossText(threat.rate)} to ${threatName(threat)} ${n(threat.rate.battles)} ${versusOverall}.${advice}`,
      evidence: [against(threat), withDeck],
    };
  }

  const threatSuggestion = (threat: Threat): Suggestion => ({
    text:
      threat.kind === "card"
        ? `You lose ${lossText(threat.rate)} when they have ${threatName(threat)} ${n(threat.rate.battles)} ${versusOverall}. Consider keeping your best answer to it in hand.`
        : `You lose ${lossText(threat.rate)} against ${threat.id === null ? threatName(threat) : `${threatName(threat)} decks`} ${n(threat.rate.battles)} ${versusOverall}. Consider what in your deck answers them.`,
    evidence: [against(threat), withDeck],
  });

  function levelSuggestions(): Suggestion[] {
    const levels = compareLevels(battles);
    // One level is 8 eighths a battle.
    if (levels.status !== "ok" || levels.totalGap > -8 * levels.battles) return [];
    const below = Math.abs(averageGap(levels.totalGap, levels.battles)).toFixed(1);
    return [
      {
        text: `Your cards are on average ${below} levels below your opponents' ${n(levels.battles)}. Consider upgrading this deck before changing it.`,
        evidence: [withDeck],
      },
    ];
  }

  function elixirSuggestions(): Suggestion[] {
    const own = checks.elixir;
    if (own === null) return [];
    return checks.deck
      .flatMap((id) => checks.topDecks.filter((t) => t.cardId === id))
      .map((top) => ({ ...top, apart: Math.abs(own - top.averageElixir) }))
      .filter((top) => top.apart >= ELIXIR_APART)
      .sort((a, b) => b.apart - a.apart || a.cardId - b.cardId)
      .map((top) => ({
        text: `Your deck averages ${own.toFixed(1)} elixir ${n(overall.battles)}, and top players' ${nameOf(top.cardId)} decks average ${top.averageElixir.toFixed(1)} (n=${String(top.decks)} top-player ${top.decks === 1 ? "deck" : "decks"}${checks.topDecksOutOfDate ? ", out of date" : ""}). Consider a ${own < top.averageElixir ? "heavier" : "lighter"} card.`,
        evidence: [withDeck],
      }));
  }

  function tiltSuggestions(): Suggestion[] {
    const { time } = checks;
    if (time.status !== "ok" || time.tilt.status !== "ok") return [];
    const { rate } = time.tilt;
    if (!isWellAbove(rate, time.overall)) return [];
    return [
      {
        text: `With any deck, you lose ${lossText(rate)} straight after 3 or more losses in a row ${n(rate.battles)} vs ${lossText(time.overall)} overall ${n(time.overall.battles)}. Consider a break after a losing run.`,
        evidence: [
          {
            label: "Battles after a losing run",
            claim: "tilt",
            scope: "all",
            battles: rate.battles,
          },
          {
            label: "Every battle, with any deck",
            claim: "time",
            scope: "all",
            battles: time.overall.battles,
          },
        ],
      },
    ];
  }

  // The gaps come first: one may take a flying card or archetype out of the threats.
  const gaps = checks.coverage
    .filter((c): c is Coverage & { item: Gap } => c.status === "gap" && c.item !== "building")
    .map(gapSuggestion);
  return [
    ...gaps,
    ...threats.map(threatSuggestion),
    ...levelSuggestions(),
    ...elixirSuggestions(),
    ...tiltSuggestions(),
  ].slice(0, MAX_SUGGESTIONS);
}
