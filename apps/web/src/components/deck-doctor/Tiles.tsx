import type { ReactNode } from "react";
import { OutOfDate } from "@/components/Panel";
import { Reveal } from "@/components/Reveal";
import {
  battlesText,
  cardName,
  cardNames,
  elixirText,
  type ElixirComparison,
  type LadderView,
} from "@/lib/deck-doctor";
import { plural, ukLongDate, ukShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Sample, TooFew } from "./Sample";
import { TrendLine } from "./TrendLine";

const TILE =
  "flex min-w-0 flex-col items-center justify-between gap-1 rounded-xl bg-inset px-1 py-2 text-center text-xs";

function Big({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("font-display text-2xl leading-none", className)}>{children}</span>;
}

/** Says a tile opens something, to the eye. */
const TapHint = () => (
  <span aria-hidden="true" className="text-muted-foreground">
    tap for more
  </span>
);

/** The deck's three figures (FR-008): win rate, average elixir and trend. */
export function Tiles({ deck }: { deck: LadderView }) {
  const { winRate, elixir, elixirComparison, trend } = deck;
  return (
    <div className="grid grid-cols-3 gap-2">
      <div className={TILE}>
        <span>Win rate</span>
        {winRate.status === "ok" ? (
          <>
            <Big>{`${String(winRate.winPercent)}%`}</Big>
            <Sample {...winRate} />
          </>
        ) : (
          <TooFew {...winRate} />
        )}
      </div>
      <Reveal
        label=": compare with top players"
        className={TILE}
        trigger={
          <>
            <span>Average elixir</span>
            <Big>{elixirText(elixir.average)}</Big>
            <TapHint />
          </>
        }
      >
        <Comparison elixir={elixirComparison} />
      </Reveal>
      <Reveal
        label=": each day's win rate"
        className={TILE}
        trigger={
          <>
            <span>Trend, last 10 days</span>
            <TrendLine points={trend} />
          </>
        }
      >
        <TrendList points={trend} />
      </Reveal>
    </div>
  );
}

/** The average elixir beside top players' decks, with both n and the sample's date (FR-012). */
function Comparison({ elixir }: { elixir: ElixirComparison }) {
  const { average, leftOut, battles, claim, sample, topPlayers } = elixir;
  return (
    <ul className="flex flex-col gap-1">
      <li>
        {`Your deck: ${elixirText(average)}, `}
        <Sample battles={battles} claim={claim} />
      </li>
      {topPlayers.map((top) => (
        <li key={top.card.id}>
          {`Top players' ${cardName(top.card)} decks: ${"average" in top ? `${top.average.toFixed(1)}, ${plural(top.decks, "deck", "decks")}` : "none to compare"}`}
        </li>
      ))}
      {topPlayers.length === 0 && <li>No win condition to compare with top players' decks</li>}
      {sample && (
        <li>
          {`Top players' decks from ${ukLongDate(sample.sampledAt)} `}
          {sample.outOfDate && <OutOfDate />}
        </li>
      )}
      {leftOut.length > 0 && <li>{`Without ${cardNames(leftOut)}: no elixir cost`}</li>}
    </ul>
  );
}

/** Each point of the trend as text (FR-009). */
function TrendList({ points }: { points: LadderView["trend"] }) {
  return (
    <>
      <span>Each day covers the 10 days up to it.</span>
      <ul className="grid gap-x-4 sm:grid-cols-2">
        {points.map((point) => (
          <li key={point.day}>
            {`${ukShortDate(point.day)}: `}
            {point.status === "ok" ? (
              <>
                {`${String(point.winPercent)}% won, `}
                <Sample {...point} />
              </>
            ) : (
              `${String(point.battles)} of ${battlesText(point.needed)}`
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
