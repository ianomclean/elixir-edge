// Builds the deck doctor's responses from the owner's battles and the stored cards (specs/004-deck-
// doctor/contracts/deck-doctor-api.md). Pure: load.ts reads D1.
import { pictureFor, type CardPictures } from "../cards/pictures";
import { isStale } from "../today/freshness";
import { rateArchetypes } from "./archetypes";
import { hasRole, notClassified } from "./card-roles";
import type {
  Archetype,
  Card,
  CardsPanel,
  Coverage,
  DeckCard,
  DeckView,
  Elixir,
  ElixirComparison,
  Levels,
  Mode,
  Overview,
  Range,
  ShownCard,
  ShownDeckCard,
  Suggestions,
  TimePattern,
} from "./contract";
import { checkCoverage, unclassified } from "./coverage";
import { listDecks, modeRates, winPercent, type WinRate } from "./decks";
import { averageElixir } from "./elixir";
import { averageGap, compareLevels } from "./levels";
import { cardsAboveOverall, lossPercent, rateCards, type LossRate } from "./loss-rates";
import { deckCards, type Battles, type CountedBattle, type PlayedBattle } from "./records";
import { MIN_ARCHETYPE_BATTLES, MIN_CARD_BATTLES, tooFew } from "./samples";
import { suggest } from "./suggestions";
import type { OwnedCard } from "./swap";
import type { TopRate } from "./swaps";
import { findTimePattern } from "./time-pattern";
import { SAMPLE_FRESH_MS, type WinConditionCount } from "./top-decks";

export interface StoredCard extends CardPictures {
  name: string;
  elixirCost: number | null;
}

/** The stored cards by ID. */
export type StoredCards = ReadonlyMap<number, StoredCard>;

/** The latest complete top-deck sample. */
export interface TopDeckSample {
  sampledAt: string;
  counts: readonly WinConditionCount[];
}

/** For each win condition, the rate of each card in top players' decks with it (F4b FR-038). */
export type TopRates = ReadonlyMap<number, ReadonlyMap<number, TopRate>>;

/** What one deck's view is worked out from. */
export interface DoctorData {
  battles: Battles;
  cards: StoredCards;
  sample: TopDeckSample | null;
  /** The cards in the owner's latest profile snapshot. */
  owned: readonly OwnedCard[];
  now: Date;
}

export const cardOf = (cards: StoredCards, id: number): Card => ({
  id,
  name: cards.get(id)?.name ?? null,
});

/** A card with its cost and the picture for its slot; both null when it isn't stored yet. */
export function shownCard(
  cards: StoredCards,
  id: number,
  slot: ShownDeckCard["slot"] = null,
): ShownCard {
  const card = cards.get(id);
  return {
    ...cardOf(cards, id),
    elixirCost: card?.elixirCost ?? null,
    picture: card ? pictureFor(card, slot) : null,
  };
}

export const shownDeck = (cards: StoredCards, deck: string): ShownDeckCard[] =>
  (deckCards(deck) ?? []).map(({ id, slot }) => ({ ...shownCard(cards, id, slot), slot }));

export const namedDeck = (cards: StoredCards, deck: string): DeckCard[] =>
  (deckCards(deck) ?? []).map(({ id, slot }) => ({ ...cardOf(cards, id), slot }));

export function elixirOf(cards: StoredCards, deck: readonly Card[]): Elixir {
  const cost = (id: number) => cards.get(id)?.elixirCost ?? null;
  return {
    average: averageElixir(deck.map(({ id }) => cost(id))),
    leftOut: deck.filter(({ id }) => cost(id) === null).map(({ id, name }) => ({ id, name })),
  };
}

/** The battles (newest first) and the dates they cover (FR-005). */
export function rangeOf(battles: readonly CountedBattle[]): Range | null {
  const [newest] = battles;
  const oldest = battles.at(-1);
  if (!newest || !oldest) return null;
  return { battles: battles.length, from: oldest.time, to: newest.time };
}

const MAX_CARDS = 10;

function cardsYouLoseTo(battles: readonly CountedBattle[], cards: StoredCards): CardsPanel {
  const rates = rateCards(battles);
  const { cards: few, mostBattles } = rates.unjudged;
  if (rates.judged.length === 0) return tooFew(mostBattles, MIN_CARD_BATTLES);
  return {
    status: "ok",
    overall: {
      lossPercent: lossPercent(rates.overall),
      battles: rates.overall.battles,
      claim: "battles",
    },
    cards: cardsAboveOverall(rates)
      .slice(0, MAX_CARDS)
      .map(({ cardId, card }) => ({
        card: cardOf(cards, cardId),
        lossPercent: lossPercent(card),
        battles: card.battles,
        claim: `card:${String(cardId)}`,
      })),
    unjudged: { cards: few, mostBattles, needed: MIN_CARD_BATTLES },
  };
}

function archetypesOf(battles: readonly CountedBattle[], cards: StoredCards): Archetype[] {
  const { judged, unjudged } = rateArchetypes(battles);
  const named = (id: number | null) => (id === null ? null : cardOf(cards, id));
  return [
    ...judged.map(({ archetype, rate }) => ({
      status: "ok" as const,
      archetype: named(archetype),
      winPercent: winPercent(rate),
      battles: rate.battles,
      claim: `archetype:${archetype === null ? "none" : String(archetype)}`,
    })),
    ...unjudged.map(({ archetype, battles: n }) => ({
      archetype: named(archetype),
      ...tooFew(n, MIN_ARCHETYPE_BATTLES),
    })),
  ];
}

function levelsOf(battles: readonly CountedBattle[]): Levels {
  const levels = compareLevels(battles);
  if (levels.status === "too_few") return levels;
  return {
    status: "ok",
    battles: levels.battles,
    claim: "battles",
    averageGap: averageGap(levels.totalGap, levels.battles),
    groups: levels.groups.map((g) => ({ ...g, claim: `level:${g.group}` })),
  };
}

/** The panels both views show, each over its own battles (FR-003). */
const bothViews = (battles: readonly CountedBattle[], cards: StoredCards) => ({
  cardsYouLoseTo: cardsYouLoseTo(battles, cards),
  archetypes: archetypesOf(battles, cards),
  levels: levelsOf(battles),
});

function timeOf(played: readonly PlayedBattle[]): TimePattern {
  const pattern = findTimePattern(played);
  if (pattern.status === "too_few") return pattern;
  const { battles, hours, sessions, overall, tilt } = pattern;
  const lost = (rate: LossRate, claim: string) => ({
    lossPercent: lossPercent(rate),
    battles: rate.battles,
    claim,
  });
  const won = (rate: WinRate, claim: string) => ({
    status: "ok" as const,
    winPercent: winPercent(rate),
    battles: rate.battles,
    claim,
  });
  return {
    status: "ok",
    battles,
    claim: "time",
    hours: hours.map((h) =>
      h.status === "ok" ? { hour: h.hour, ...won(h.rate, `hour:${String(h.hour)}`) } : h,
    ),
    sessions: sessions.map((s) =>
      s.status === "ok" ? { session: s.session, ...won(s.rate, `session:${s.session}`) } : s,
    ),
    overall: lost(overall, "time"),
    tilt: tilt.status === "ok" ? { status: "ok", ...lost(tilt.rate, "tilt") } : tilt,
  };
}

/** The "All decks" view (FR-003). */
export function overview({ played, counted }: Battles, cards: StoredCards): Overview {
  return {
    range: rangeOf(counted),
    decks: listDecks(counted).map((played) => {
      const deck = namedDeck(cards, played.deck);
      return { ...played, cards: deck, elixir: elixirOf(cards, deck) };
    }),
    ...bothViews(counted, cards),
    time: timeOf(played),
    unclassified: notClassified([...cards].map(([id, { name }]) => ({ id, name }))),
  };
}

const modesOf = (battles: readonly CountedBattle[]): Mode[] =>
  modeRates(battles).map((m) => {
    if (m.status === "too_few") return m;
    const { mode, status, rate } = m;
    const claim = `mode:${mode}`;
    return { mode, status, winPercent: winPercent(rate), battles: rate.battles, claim };
  });

function coverageOf(battles: number, cards: StoredCards, deck: readonly number[]): Coverage {
  const named = (ids: readonly number[]) => ids.map((id) => cardOf(cards, id));
  return {
    battles,
    claim: "battles",
    unclassified: named(unclassified(deck)),
    items: checkCoverage(deck).map((item) => ({ ...item, cards: named(item.cards) })),
  };
}

/** When the sample was taken, and whether that is over 48 hours ago (FR-021). */
export const sampleAge = (sample: TopDeckSample | null, now: Date) =>
  sample && {
    sampledAt: sample.sampledAt,
    outOfDate: isStale(sample.sampledAt, now, SAMPLE_FRESH_MS),
  };

export function elixirComparison(
  battles: number,
  { cards, sample, now }: Pick<DoctorData, "cards" | "sample" | "now">,
  deck: readonly Card[],
): ElixirComparison {
  return {
    ...elixirOf(cards, deck),
    battles,
    claim: "battles",
    sample: sampleAge(sample, now),
    topPlayers: deck
      .filter(({ id }) => hasRole(id, "winCondition"))
      .map(({ id }) => {
        const count = sample?.counts.find((c) => c.cardId === id);
        const card = cardOf(cards, id);
        return count
          ? { card, decks: count.decks, average: count.averageElixir }
          : { card, decks: 0 as const };
      }),
  };
}

function suggestionsFor(
  { battles: { played }, cards, owned }: DoctorData,
  battles: readonly CountedBattle[],
  deck: readonly number[],
  elixir: ElixirComparison,
): Suggestions {
  const items = suggest({
    deck,
    battles,
    coverage: checkCoverage(deck),
    elixir: elixir.average,
    topDecks: elixir.topPlayers.flatMap((top) =>
      "average" in top
        ? [{ cardId: top.card.id, decks: top.decks, averageElixir: top.average }]
        : [],
    ),
    topDecksOutOfDate: elixir.sample?.outOfDate ?? false,
    time: findTimePattern(played),
    owned,
    nameOf: (id) => cards.get(id)?.name ?? "unknown card",
    costOf: (id) => cards.get(id)?.elixirCost ?? null,
  });
  return { battles: battles.length, claim: "battles", items };
}

/** One deck's view (FR-003), or null if the owner never played it in a counted battle. */
export function deckView(data: DoctorData, deck: string): DeckView | null {
  const { cards } = data;
  const battles = data.battles.counted.filter((b) => b.deck === deck);
  const range = rangeOf(battles);
  if (!range) return null;
  const own = namedDeck(cards, deck);
  const ids = own.map((c) => c.id);
  const elixir = elixirComparison(battles.length, data, own);
  return {
    deck,
    cards: own,
    range,
    suggestions: suggestionsFor(data, battles, ids, elixir),
    modes: modesOf(battles),
    coverage: coverageOf(battles.length, cards, ids),
    elixir,
    ...bothViews(battles, cards),
  };
}
