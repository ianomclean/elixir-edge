import { CardPicture } from "@/components/CardPicture";
import { DeckRow } from "@/components/DeckRow";
import { Panel } from "@/components/Panel";
import {
  battlesHref,
  battlesText,
  battlesUrl,
  claimTitle,
  DECK_DOCTOR_PATH,
  isEvidence,
  MODES,
  WAR_PATH,
  type Counted,
  type Evidence,
} from "@/lib/deck-doctor";
import { ukDateTime } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { Loading } from "./Loading";

const RESULTS = {
  win: { word: "Won", className: "text-win-text" },
  loss: { word: "Lost", className: "text-loss-text" },
  draw: { word: "Drew", className: "text-foreground" },
};

function Battle({ battle }: { battle: Evidence["battles"][number] }) {
  const { time, mode, result, ownCrowns, opponentCrowns, own, opponents } = battle;
  const { word, className } = RESULTS[result];
  return (
    <li className="flex flex-col gap-1 rounded-xl bg-inset p-3 text-sm">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className={`text-base font-bold ${className}`}>
          {`${word} ${String(ownCrowns)}–${String(opponentCrowns)}`}
        </span>
        <span className="text-xs text-muted-foreground">{`${MODES[mode]} · ${ukDateTime(time)}`}</span>
      </p>
      <span className="text-xs font-semibold">You</span>
      <DeckRow label="Your deck" cards={own} />
      <span className="text-xs font-semibold">Opponent</span>
      {opponents.map((cards, i) => (
        <DeckRow key={i} label="Opponent's deck" cards={cards} />
      ))}
    </li>
  );
}

/** Exactly the battles behind a claim, newest first (FR-007). */
export function BattlesScreen({ page, ...counted }: Required<Counted>) {
  const { state, retry } = useApi(battlesUrl({ ...counted, page }), isEvidence);
  const link = "flex min-h-11 items-center underline";
  return (
    <>
      <a
        href={counted.mode === "war" ? WAR_PATH : DECK_DOCTOR_PATH}
        className={`${link} self-start text-sm`}
      >
        Back to the deck doctor
      </a>
      <Loading state={state} retry={retry}>
        {(evidence) => (
          <Panel
            title={claimTitle(evidence)}
            aside={
              <span className="text-xs text-muted-foreground">
                {`${battlesText(evidence.total)}, newest first${evidence.pages > 1 ? ` · page ${String(evidence.page)} of ${String(evidence.pages)}` : ""}`}
              </span>
            }
          >
            {evidence.deck && (
              <div className="flex flex-col gap-1">
                <span className="text-xs">
                  {`With this deck${evidence.mode ? ` · ${MODES[evidence.mode]}` : ""}`}
                </span>
                <ul aria-label="With this deck" className="grid grid-cols-8 gap-1">
                  {evidence.deck.map((card) => (
                    <li key={card.id} className="min-w-0">
                      <CardPicture card={card} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <ul aria-label="Battles" className="flex flex-col gap-2">
              {evidence.battles.map((battle, i) => (
                <Battle key={i} battle={battle} />
              ))}
            </ul>
            <div className="flex gap-6 text-sm font-semibold">
              {evidence.page > 1 && (
                <a href={battlesHref({ ...counted, page: evidence.page - 1 })} className={link}>
                  Newer battles
                </a>
              )}
              {evidence.page < evidence.pages && (
                <a href={battlesHref({ ...counted, page: evidence.page + 1 })} className={link}>
                  Older battles
                </a>
              )}
            </div>
          </Panel>
        )}
      </Loading>
    </>
  );
}
