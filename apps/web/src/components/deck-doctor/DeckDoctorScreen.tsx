import type { ReactNode } from "react";
import { Panel } from "@/components/today/Panel";
import { CardContent } from "@/components/ui/card";
import {
  battlesText,
  cardName,
  cardNames,
  DECK_DOCTOR_PATH,
  deckHref,
  deckUrl,
  isDeckView,
  elixirText,
  isOverview,
  OVERVIEW_URL,
  type Overview,
} from "@/lib/deck-doctor";
import { ukLongDate } from "@/lib/format";
import { useApi, type ApiState } from "@/lib/use-api";
import { LoadFailed } from "../LoadFailed";
import { ArchetypesPanel } from "./ArchetypesPanel";
import { CardsPanel } from "./CardsPanel";
import { CoveragePanel } from "./CoveragePanel";
import { ElixirPanel } from "./ElixirPanel";
import { LevelsPanel } from "./LevelsPanel";
import { ModesPanel } from "./ModesPanel";
import { DeckContext, Sample } from "./Sample";
import { SuggestionsPanel } from "./SuggestionsPanel";
import { TimePanel } from "./TimePanel";

/** A screen's data once loaded, or why there is none (FR-028: the footer is outside this). */
export function Loading<T>({
  state,
  retry,
  children,
}: {
  state: ApiState<T>;
  retry: () => void;
  children: (data: T) => ReactNode;
}) {
  if (state.status === "failed") return <LoadFailed retry={retry} />;
  if (state.status === "loading") return <p className="text-sm">Loading…</p>;
  return <>{children(state.data)}</>;
}

/** The dates the figures cover (FR-005). */
export function RangeText({ range }: { range: Overview["range"] }) {
  if (!range) return <p className="text-sm">No battles to work from yet.</p>;
  const [from, to] = [ukLongDate(range.from), ukLongDate(range.to)];
  return (
    <p className="text-sm">
      {`${battlesText(range.battles)}, ${from === to ? `on ${from}` : `from ${from} to ${to}`}. Only battles with one player and one 8-card deck on each side count.`}
    </p>
  );
}

/** Cards the checks can't judge until the owner adds them to the card-role list (FR-015). */
function Unclassified({ cards }: { cards: Overview["unclassified"] }) {
  if (cards.length === 0) return null;
  const count = cards.length === 1 ? "1 card" : `${String(cards.length)} cards`;
  return (
    <p className="text-sm">{`${count} not classified yet: ${cards.map(cardName).join(", ")}.`}</p>
  );
}

/** Every deck played, the last played first, each a link to its own view (FR-002, FR-003). */
function DeckList({ decks }: { decks: Overview["decks"] }) {
  return (
    <Panel title="Your decks">
      <CardContent>
        {decks.length === 0 ? (
          <p>No decks yet: play a battle to see one here.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {decks.map(({ deck, cards, battles, lastPlayed, elixir }) => (
              <li key={deck} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                <a href={deckHref(deck)} className="font-semibold underline">
                  {cardNames(cards)}
                </a>
                <span>
                  {`${elixirText(elixir)}, `}
                  <Sample battles={battles} claim="battles" deck={deck} />
                </span>
                <span>{`Last played ${ukLongDate(lastPlayed)}`}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Panel>
  );
}

function AllDecks() {
  const { state, retry } = useApi(OVERVIEW_URL, isOverview);
  return (
    <Loading state={state} retry={retry}>
      {({ range, decks, cardsYouLoseTo, archetypes, levels, time, unclassified }) => (
        <>
          <RangeText range={range} />
          <Unclassified cards={unclassified} />
          <DeckList decks={decks} />
          <CardsPanel cards={cardsYouLoseTo} />
          <ArchetypesPanel archetypes={archetypes} />
          <LevelsPanel levels={levels} />
          <TimePanel time={time} />
        </>
      )}
    </Loading>
  );
}

function OneDeck({ deck }: { deck: string }) {
  const { state, retry } = useApi(deckUrl(deck), isDeckView);
  return (
    <Loading state={state} retry={retry}>
      {({
        cards,
        range,
        suggestions,
        modes,
        coverage,
        elixir,
        cardsYouLoseTo,
        archetypes,
        levels,
      }) => (
        <>
          <p className="font-semibold">{cardNames(cards)}</p>
          <RangeText range={range} />
          <SuggestionsPanel deck={deck} suggestions={suggestions} />
          <ModesPanel modes={modes} />
          <CoveragePanel coverage={coverage} />
          <ElixirPanel elixir={elixir} />
          <CardsPanel cards={cardsYouLoseTo} />
          <ArchetypesPanel archetypes={archetypes} />
          <LevelsPanel levels={levels} />
        </>
      )}
    </Loading>
  );
}

/** The deck doctor: every deck together, or the one in the address (FR-001 to FR-003). */
export function DeckDoctorScreen({ deck }: { deck: string | null }) {
  if (deck === null) {
    return (
      <>
        <h2 className="text-lg font-bold">All decks</h2>
        <AllDecks />
      </>
    );
  }
  return (
    <>
      <h2 className="text-lg font-bold">One deck</h2>
      <a href={DECK_DOCTOR_PATH} className="flex min-h-11 items-center text-sm underline">
        Back to all decks
      </a>
      <DeckContext value={deck}>
        <OneDeck deck={deck} />
      </DeckContext>
    </>
  );
}
