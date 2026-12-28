import type { ReactNode } from "react";
import { CardPicture } from "@/components/CardPicture";
import { CopyDeck } from "@/components/CopyDeck";
import { OutOfDate, Panel } from "@/components/Panel";
import { Reveal } from "@/components/Reveal";
import { cardName, type Ideas, type LevelledCard } from "@/lib/deck-doctor";
import { ukLongDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Sample } from "./Sample";

type Idea = Ideas["items"][number];
type Reason = Idea["reasons"][number];

function Side({ label, card, look }: { label: string; card: LevelledCard; look: string }) {
  return (
    <div className="flex w-24 min-w-0 flex-col items-center gap-2 text-center">
      <span className="text-sm font-bold">{label}</span>
      <CardPicture card={card} className={cn("w-20 rounded-md outline-3 outline-offset-2", look)} />
      <span className="text-sm">{cardName(card)}</span>
    </div>
  );
}

function ReasonLine({ reason: { text, evidence, sample } }: { reason: Reason }) {
  return (
    <li className="flex flex-wrap items-center gap-x-2">
      <span className="min-w-0">{text}</span>
      {evidence.map(({ label, claim, battles }) => (
        <span key={claim} className="text-xs">
          {battles > 0 ? (
            <Sample battles={battles} claim={claim}>
              {label}
            </Sample>
          ) : (
            label
          )}
        </span>
      ))}
      {sample && (
        <>
          {sample.outOfDate && <OutOfDate />}
          <Reveal label="Which top players?">
            {`Battles of top players' ${cardName(sample.winCondition)} decks with this card, ${ukLongDate(sample.sampledAt)}`}
          </Reveal>
        </>
      )}
    </li>
  );
}

interface Props {
  title: string;
  ideas: Ideas;
  /** The idea shown, from 0. */
  shown: number;
  onNext: () => void;
  /** The deck as it is, in the order of its latest battle. */
  cards: readonly LevelledCard[];
  copyLabel: string;
  /** Shown above the idea. */
  note?: string | undefined;
  /** Shown when there is no swap, such as a button that copies the deck as it is. */
  children?: ReactNode;
}

/** One swap to try at a time, and the way to use it (FR-013, FR-017, FR-019). */
export function SwapPanel({
  title,
  ideas: { items, battles, claim },
  shown,
  onNext,
  cards,
  copyLabel,
  note,
  children,
}: Props) {
  const idea = items[shown];
  return (
    <Panel
      title={title}
      className="rounded-xl outline-2 outline-gold"
      aside={
        items.length > 1 && (
          <button
            type="button"
            onClick={onNext}
            className="min-h-11 text-sm font-semibold text-gold underline underline-offset-2"
          >
            {`Idea ${String(shown + 1)} of ${String(items.length)} · next`}
          </button>
        )
      }
    >
      {note !== undefined && <p className="text-sm font-semibold">{note}</p>}
      {idea ? (
        <>
          <div aria-live="polite" className="flex flex-col gap-4">
            <div className="flex items-center justify-center gap-4">
              <Side label="Take out" card={idea.out} look="outline-loss" />
              <span aria-hidden="true" className="text-3xl text-gold">
                →
              </span>
              <Side label="Put in" card={idea.in} look="outline-good" />
            </div>
            <ul aria-label="Why" className="flex list-none flex-col gap-1 text-sm">
              {idea.reasons.map((reason) => (
                <ReasonLine key={reason.text} reason={reason} />
              ))}
            </ul>
          </div>
          <CopyDeck
            label={copyLabel}
            cards={cards.map(({ id }) => (id === idea.out.id ? idea.in.id : id))}
          />
        </>
      ) : (
        <>
          <p className="text-sm">
            {"No swap found · "}
            <Sample battles={battles} claim={claim} />
            {" checked"}
          </p>
          {children}
        </>
      )}
    </Panel>
  );
}
