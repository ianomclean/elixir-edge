// Up to three swaps to try, with reasons (specs/006-deck-doctor-v2 FR-013 to FR-017). Fixed templates
// filled with figures from the other checks: no AI writes, chooses or rewords them, so the same data
// always gives the same ideas. Pure.
import { gameLevel } from "./card-levels";
import { hasRole } from "./card-roles";
import type { Ideas, LevelledCard, ShownCard } from "./contract";
import { checkCoverage, type Coverage, type CoverageItem } from "./coverage";
import { averageElixir } from "./elixir";
import { cardsAboveOverall, lossPercent, rateCards, type CardRate } from "./loss-rates";
import type { CountedBattle } from "./records";
import { isWellAbove } from "./suggestions";
import type { OwnedCard } from "./swap";
import { answerTo, MIN_TOP_PLAYER_BATTLES, rankSwaps, type Swap, type TopRate } from "./swaps";
import { shownCard, type StoredCards } from "./views";

type Idea = Ideas["items"][number];
type Reason = Idea["reasons"][number];

const MAX_IDEAS = 3;
const MAX_REASONS = 3;

export interface IdeaData {
  /** The deck as shown. */
  deck: readonly LevelledCard[];
  /** The card it is named after. */
  winCondition: ShownCard | null;
  /** Its counted battles in the tab's mode. */
  battles: readonly CountedBattle[];
  cards: StoredCards;
  owned: readonly OwnedCard[];
  /** The game's highest level. */
  topLevel: number;
  /** The latest top-player sample, and its rates in decks with this win condition. */
  sample: { sampledAt: string; outOfDate: boolean } | null;
  topRates: ReadonlyMap<number, TopRate>;
  /** Cards that can't come in: those in the other war decks (FR-024). */
  taken?: ReadonlySet<number>;
}

/** Why a swap is wanted: a gap, a card lost to, or both when the same role answers them (FR-014). */
interface Check {
  item: CoverageItem;
  gap: Coverage | null;
  threat: CardRate | null;
}

const GAPS: Record<CoverageItem, string> = {
  hitsAir: "None of your cards hits air",
  smallSpell: "Your deck has no small spell",
  secondSpell: "Your deck has no big spell or second small spell",
  winCondition: "Your deck has no win condition",
  tankKiller: "Your deck has no tank killer",
  building: "Your deck has no building",
};
const DOES: Record<CoverageItem, string> = {
  hitsAir: "hits air",
  smallSpell: "is a small spell",
  secondSpell: "is a second small spell",
  winCondition: "is a win condition",
  tankKiller: "is a tank killer",
  building: "is a building",
};

const battlesLabel = (n: number) => `${String(n)} ${n === 1 ? "battle" : "battles"}`;
/** At most two decimal places (FR-017). */
const elixir = (average: number) => String(Math.round(average * 100) / 100);

/** The checks that fire, gaps first, each card lost to beside the gap its answer would fill. */
function findChecks(gaps: readonly Coverage[], threats: { item: CoverageItem; rate: CardRate }[]) {
  const left = [...threats];
  const checks = gaps.map((gap): Check => {
    const same = left.findIndex((t) => t.item === gap.item);
    const [threat] = same < 0 ? [] : left.splice(same, 1);
    return { item: gap.item, gap, threat: threat?.rate ?? null };
  });
  return [...checks, ...left.map(({ item, rate }): Check => ({ item, gap: null, threat: rate }))];
}

/** Each check's best swap, then each one's next best, and no pair twice (FR-014). */
function pick(checks: { check: Check; swaps: Swap[] }[]): { check: Check; swap: Swap }[] {
  const picked: { check: Check; swap: Swap }[] = [];
  const isNew = (swap: Swap) =>
    !picked.some((p) => p.swap.in === swap.in && p.swap.out === swap.out);
  // Three rounds are enough for three ideas, even from one check.
  for (let round = 0; round < MAX_IDEAS; round++) {
    for (const { check, swaps } of checks) {
      const swap = swaps.find(isNew);
      if (swap) picked.push({ check, swap });
    }
  }
  return picked.slice(0, MAX_IDEAS);
}

export function findIdeas(data: IdeaData): Ideas {
  const { battles, cards, winCondition, sample, topRates, topLevel } = data;
  const deck = data.deck.map((c) => c.id);
  const costOf = (id: number) => cards.get(id)?.elixirCost ?? null;
  const nameOf = (id: number) => cards.get(id)?.name ?? "unknown card";
  const rates = rateCards(battles);
  const threats = cardsAboveOverall(rates).flatMap((rate) => {
    const item = isWellAbove(rate.card, rates.overall)
      ? answerTo(rate.cardId, { deck, costOf })
      : null;
    return item ? [{ item, rate }] : [];
  });
  const gaps = checkCoverage(deck).filter((c) => c.status === "gap");
  const withDeck = {
    label: battlesLabel(battles.length),
    claim: "battles",
    battles: battles.length,
  };

  const gapReason = ({ item, have }: Coverage): Reason => ({
    kind: "gap",
    text: have > 0 ? `Only ${String(have)} of your cards hits air` : GAPS[item],
    evidence: [withDeck],
    sample: null,
  });
  const lossReason = ({ cardId, card }: CardRate): Reason => ({
    kind: "loss",
    text: `You lost ${String(lossPercent(card))}% of ${battlesLabel(card.battles)} against ${nameOf(cardId)}, against ${String(lossPercent(rates.overall))}% overall`,
    evidence: [
      {
        label: battlesLabel(card.battles),
        claim: `card:${String(cardId)}`,
        battles: card.battles,
      },
      { ...withDeck, label: `${withDeck.label} overall` },
    ],
    sample: null,
  });

  function topReason({ in: id }: Swap): Reason[] {
    const rate = topRates.get(id);
    if (!sample || !winCondition || !rate || rate.battles < MIN_TOP_PLAYER_BATTLES) return [];
    const won = Math.round((100 * rate.wins) / rate.battles);
    return [
      {
        kind: "topPlayers",
        text: `Top players: ${String(won)}% win, n=${String(rate.battles)}`,
        evidence: [],
        sample: { ...sample, winCondition },
      },
    ];
  }

  function levelReason(swap: Swap, into: LevelledCard, out: LevelledCard): Reason {
    const than =
      into.level === out.level
        ? `the same as ${nameOf(swap.out)}`
        : `and ${nameOf(swap.out)} is ${String(out.level)}`;
    const [before, after] = [deck, deck.map((id) => (id === swap.out ? swap.in : id))].map((ids) =>
      elixir(averageElixir(ids.map(costOf)) ?? 0),
    );
    const cost =
      before === after
        ? `stays at ${String(before)}`
        : `goes from ${String(before)} to ${String(after)}`;
    return {
      kind: "levels",
      text: `Your ${nameOf(swap.in)} is level ${String(into.level)}, ${than}. Deck ${cost} elixir`,
      evidence: [],
      sample: null,
    };
  }

  function roleReason(item: CoverageItem, swap: Swap): Reason {
    const isBig = item === "secondSpell" && hasRole(swap.in, "bigSpell");
    const bothBuildings =
      item !== "building" && [swap.in, swap.out].every((id) => hasRole(id, "building"));
    return {
      kind: "role",
      text: `${nameOf(swap.in)} ${isBig ? "is a big spell" : DOES[item]}${bothBuildings ? `, and is a building like ${nameOf(swap.out)}` : ""}`,
      evidence: [],
      sample: null,
    };
  }

  function ideaOf({ item, gap, threat }: Check, swap: Swap): Idea[] {
    const out = data.deck.find((c) => c.id === swap.out);
    const own = data.owned.find((c) => c.id === swap.in);
    if (!out || !own) return [];
    const into: LevelledCard = {
      ...shownCard(cards, swap.in),
      slot: null,
      level: gameLevel(own, topLevel),
    };
    return [
      {
        out,
        in: into,
        answers: threats.filter((t) => t.item === item).map((t) => t.rate.cardId),
        reasons: [
          ...(gap ? [gapReason(gap)] : []),
          ...(threat ? [lossReason(threat)] : []),
          ...topReason(swap),
          levelReason(swap, into, out),
          roleReason(item, swap),
        ].slice(0, MAX_REASONS),
      },
    ];
  }

  const swapData = {
    deck,
    owned: data.owned,
    costOf,
    topRates: sample && winCondition ? topRates : new Map<number, TopRate>(),
    taken: data.taken ?? new Set<number>(),
  };
  const checks = findChecks(gaps, threats).map((check) => ({
    check,
    swaps: rankSwaps(check.item, swapData),
  }));
  return {
    battles: battles.length,
    claim: "battles",
    items: pick(checks).flatMap(({ check, swap }) => ideaOf(check, swap)),
  };
}
