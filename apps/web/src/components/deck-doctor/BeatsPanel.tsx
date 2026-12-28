import { CardPicture } from "@/components/CardPicture";
import { Panel } from "@/components/Panel";
import { Reveal } from "@/components/Reveal";
import { battlesText, cardName, type Beats } from "@/lib/deck-doctor";
import { Sample, TooFew } from "./Sample";

type Judged = Extract<Beats, { status: "ok" }>;

/** Where the deck's own loss rate falls on a bar. */
const Marker = ({ percent }: { percent: number }) => (
  <span
    data-testid="average"
    className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-foreground"
    style={{ left: `${String(percent)}%` }}
  />
);

function Row({ row, overall }: { row: Judged["cards"][number]; overall: number }) {
  const { card, lossPercent, battles, claim } = row;
  return (
    <li className="flex flex-wrap items-center gap-x-3 rounded-xl bg-inset p-2">
      <Reveal
        label=": elixir cost"
        className="w-11"
        trigger={<CardPicture card={card} />}
      >{`${cardName(card)}, ${card.elixirCost === null ? "elixir cost unknown" : `${String(card.elixirCost)} elixir`}`}</Reveal>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="flex justify-between gap-2 font-semibold">
          <span>{cardName(card)}</span>
          <span className="whitespace-nowrap text-loss-text">{`${String(lossPercent)}% lost`}</span>
        </p>
        <div aria-hidden="true" className="relative h-2 rounded-full bg-border">
          <span
            data-testid="bar"
            className="block h-full rounded-full bg-loss"
            style={{ width: `${String(lossPercent)}%` }}
          />
          <Marker percent={overall} />
        </div>
        <span className="text-xs">
          <Sample
            battles={battles}
            claim={claim}
          >{`${battlesText(battles)} · tap to see them`}</Sample>
        </span>
      </div>
    </li>
  );
}

/** Up to 4 cards the deck loses to more often than it loses overall (FR-010). */
export function BeatsPanel({ beats }: { beats: Beats }) {
  return (
    <Panel
      title="What beats this deck"
      aside={
        beats.status === "ok" && (
          <span className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
            <span aria-hidden="true" className="h-3 w-0.5 bg-foreground" />
            <span>{`your average: ${String(beats.overall.lossPercent)}% lost · `}</span>
            <Sample {...beats.overall} />
          </span>
        )
      }
    >
      {beats.status === "too_few" ? (
        <p className="text-sm">
          Most battles against one card: <TooFew {...beats} />
        </p>
      ) : beats.cards.length === 0 ? (
        <p className="text-sm">No card is above your average</p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {beats.cards.map((row) => (
            <Row key={row.card.id} row={row} overall={beats.overall.lossPercent} />
          ))}
        </ul>
      )}
    </Panel>
  );
}
