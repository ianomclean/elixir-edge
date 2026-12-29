import { useRef, useState } from "react";
import { CardPicture } from "@/components/CardPicture";
import { CopyDeck } from "@/components/CopyDeck";
import { CostsAndLevels } from "@/components/DeckRow";
import { Panel } from "@/components/Panel";
import { Reveal } from "@/components/Reveal";
import {
  cardName,
  isWar,
  WAR_URL,
  winConditionName,
  type War,
  type WarDeckView,
} from "@/lib/deck-doctor";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { rangeText } from "./LadderTab";
import { Loading } from "./Loading";
import { ClaimContext, Sample, TooFew } from "./Sample";
import { SwapPanel } from "./SwapPanel";

/** "1, 2 and 4". */
const listed = (numbers: readonly number[]) =>
  `${numbers.slice(0, -1).join(", ")} and ${String(numbers.at(-1))}`;

/** Whether two decks share a card, which the game doesn't allow in one war day (FR-023). */
function Banner({ shared, differentCards }: Pick<War, "shared" | "differentCards">) {
  const different = `${String(differentCards)} different ${differentCards === 1 ? "card" : "cards"}`;
  if (shared.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-xl border-2 border-good px-3 py-2 text-sm font-semibold text-good">
        <span aria-hidden="true">✓</span>
        <span>{`No card is used in two decks · ${different}`}</span>
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border-2 border-loss px-3 py-2 text-sm font-semibold text-loss-text">
      <p className="flex items-center gap-2">
        <span aria-hidden="true">!</span>
        <span>{`${shared.length === 1 ? "A card is" : "Cards are"} used in two decks · ${different}`}</span>
      </p>
      <ul aria-label="Shared cards" className="flex flex-wrap gap-x-4 gap-y-2">
        {shared.map(({ card, decks }) => (
          <li key={card.id} className="flex items-center gap-2">
            <CardPicture card={card} className="w-8 text-foreground" />
            <span>{`${cardName(card)} is in decks ${listed(decks)}`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface DeckProps {
  deck: WarDeckView;
  selected: boolean;
  /** The card its fix takes out, while it is the selected deck. */
  out: number | undefined;
  onSelect: () => void;
}

function WarDeck({ deck, selected, out, onSelect }: DeckProps) {
  const { number, cards, winRate, playedToday, range } = deck;
  return (
    <ClaimContext value={{ deck: deck.deck, mode: "war" }}>
      <Panel
        title={`Deck ${String(number)} · ${winConditionName(deck)}`}
        className={cn("relative rounded-xl", selected && "outline-3 outline-gold")}
        aside={
          <span className="z-10 flex items-center gap-1 text-sm">
            {winRate.status === "ok" ? (
              <>
                <strong className={winRate.winPercent >= 50 ? "text-win-text" : "text-loss-text"}>
                  {`${String(winRate.winPercent)}% won`}
                </strong>
                <span aria-hidden="true">·</span>
                <Sample {...winRate} />
              </>
            ) : (
              <TooFew {...winRate} />
            )}
          </span>
        }
      >
        <ul aria-label={`Deck ${String(number)}'s cards`} className="grid grid-cols-8 gap-1.5">
          {cards.map(({ level, ...card }) => (
            <li key={`${String(card.id)}-${String(level)}`} className="relative min-w-0">
              <CardPicture
                card={card}
                className={cn(card.id === out && "rounded-sm outline-3 outline-loss")}
              />
              {card.id === out && (
                <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded-sm bg-loss px-0.5 text-[0.625rem] font-bold text-ink">
                  Swap
                </span>
              )}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
          {playedToday !== null && (
            <span className={playedToday ? "font-semibold text-good" : "text-muted-foreground"}>
              {playedToday ? "Played today" : "Not played yet today"}
            </span>
          )}
          <Reveal label={`More about deck ${String(number)}`} className="z-10 ml-auto">
            <p>{`${rangeText(range)}. Duels and boat battles count in no win rate`}</p>
            <CostsAndLevels cards={cards} />
          </Reveal>
        </div>
        {/* Covers the panel, so that a tap anywhere but on a link selects the deck. */}
        <button
          type="button"
          aria-pressed={selected}
          onClick={onSelect}
          className="absolute inset-0 rounded-xl"
        >
          <span className="sr-only">{`Show the fix for deck ${String(number)}`}</span>
        </button>
      </Panel>
    </ClaimContext>
  );
}

function WarDecks({ war }: { war: War }) {
  const { decks, week } = war;
  const [selected, setSelected] = useState(war.selected);
  const [shown, setShown] = useState(0);
  const fix = useRef<HTMLDivElement>(null);
  const deck = decks.find((d) => d.number === selected);
  if (!deck) return <p>No war decks yet</p>;
  const { items } = deck.swaps;
  const copyLabel = `Copy deck ${String(deck.number)} to Clash Royale`;
  return (
    <>
      <p className="flex justify-between text-sm font-semibold">
        <span>{week === "this" ? "This week" : "Last week"}</span>
        {deck.playedToday === null && <span className="text-muted-foreground">No war today</span>}
      </p>
      <Banner {...war} />
      {decks.map((d) => (
        <WarDeck
          key={d.number}
          deck={d}
          selected={d === deck}
          out={d === deck ? items[shown]?.out.id : undefined}
          onSelect={() => {
            setSelected(d.number);
            setShown(0);
            fix.current?.scrollIntoView({ block: "nearest" });
          }}
        />
      ))}
      <div ref={fix} className="scroll-mb-28">
        <ClaimContext value={{ deck: deck.deck, mode: "war" }}>
          <SwapPanel
            title={`Fix for deck ${String(deck.number)}`}
            ideas={deck.swaps}
            shown={shown}
            onNext={() => {
              setShown((shown + 1) % items.length);
            }}
            cards={deck.cards}
            copyLabel={copyLabel}
          >
            <p className="text-sm">Copies the deck as it is</p>
            <CopyDeck label={copyLabel} cards={deck.cards.map((c) => c.id)} />
          </SwapPanel>
        </ClaimContext>
      </div>
    </>
  );
}

/** The War decks tab (specs/006-deck-doctor-v2 US3). */
export function WarTab() {
  const { state, retry } = useApi(WAR_URL, isWar);
  return (
    <Loading state={state} retry={retry}>
      {(war) => <WarDecks war={war} />}
    </Loading>
  );
}
