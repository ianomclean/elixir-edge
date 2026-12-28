import { useState } from "react";
import { Panel } from "@/components/Panel";
import { Reveal } from "@/components/Reveal";
import {
  battlesText,
  cardName,
  elixirText,
  isLadder,
  LADDER_URL,
  type LadderView,
} from "@/lib/deck-doctor";
import { ukLongDate } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { BeatsPanel } from "./BeatsPanel";
import { Chips } from "./Chips";
import { DeckCards } from "./DeckCards";
import { Loading } from "./Loading";
import { ClaimContext } from "./Sample";
import { SwapPanel } from "./SwapPanel";
import { Tiles } from "./Tiles";

/** "Hog Rider 2.6" (FR-008). */
export const deckName = ({ winCondition, elixir }: Pick<LadderView, "winCondition" | "elixir">) =>
  `${winCondition ? cardName(winCondition) : "No win condition"} ${elixirText(elixir.average)}`;

/** The dates a deck's figures cover (FR-006). */
export function rangeText(range: LadderView["range"]): string {
  if (!range) return "No battle with this deck counts yet";
  const [from, to] = [ukLongDate(range.from), ukLongDate(range.to)];
  const dates = from === to ? `on ${from}` : `from ${from} to ${to}`;
  return `${battlesText(range.battles)}, ${dates}: those with one player and one 8-card deck on each side`;
}

function LadderDeck({ deck, answer }: { deck: LadderView; answer: number | null }) {
  const { items } = deck.swaps;
  const answering = answer === null ? 0 : items.findIndex((i) => i.answers.includes(answer));
  const [shown, setShown] = useState(Math.max(0, answering));
  return (
    <ClaimContext value={{ deck: deck.deck, mode: "ladder_pol" }}>
      <Panel
        title={deckName(deck)}
        display
        aside={
          <>
            <span className="text-sm text-muted-foreground">
              {`${String(deck.used)} of your last ${String(deck.of)} ladder ${deck.of === 1 ? "battle" : "battles"}`}
            </span>
            <Reveal label="Which battles count?">{rangeText(deck.range)}</Reveal>
          </>
        }
      >
        <DeckCards cards={deck.cards} out={items[shown]?.out.id} />
        <Tiles deck={deck} />
      </Panel>
      <BeatsPanel beats={deck.beats} />
      <SwapPanel
        title="A swap to try"
        ideas={deck.swaps}
        shown={shown}
        onNext={() => {
          setShown((shown + 1) % items.length);
        }}
        cards={deck.cards}
        copyLabel="Copy new deck to Clash Royale"
        note={answering < 0 ? "No swap for this card" : undefined}
      />
      <Chips chips={deck.chips} unclassified={deck.unclassified} />
    </ClaimContext>
  );
}

interface Props {
  /** The card whose fix "See the fix" on Today asked for (FR-030). */
  answer?: number | null;
}

/** The Ladder deck tab (specs/006-deck-doctor-v2 US1, US2). */
export function LadderTab({ answer = null }: Props) {
  const { state, retry } = useApi(LADDER_URL, isLadder);
  return (
    <Loading state={state} retry={retry}>
      {({ deck }) =>
        deck ? <LadderDeck deck={deck} answer={answer} /> : <p>No ladder battles yet</p>
      }
    </Loading>
  );
}
