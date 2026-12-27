import { Panel } from "@/components/today/Panel";
import { CardContent } from "@/components/ui/card";
import {
  battlesHref,
  battlesText,
  battlesUrl,
  cardName,
  cardNames,
  claimTitle,
  DECK_DOCTOR_PATH,
  deckHref,
  isEvidence,
  MODES,
  type Evidence,
  type EvidenceCard,
} from "@/lib/deck-doctor";
import { ukDateTime } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { Loading } from "./DeckDoctorScreen";

const RESULTS = { win: "Won", loss: "Lost", draw: "Drew" };

function DeckLine({ label, cards }: { label: string; cards: EvidenceCard[] }) {
  return (
    <p>
      <span className="font-semibold">{`${label}: `}</span>
      {cards
        .map((c) => `${cardName(c)} level ${String(c.level)} of ${String(c.maxLevel)}`)
        .join(", ")}
    </p>
  );
}

function Battle({ battle }: { battle: Evidence["battles"][number] }) {
  const { time, mode, result, ownCrowns, opponentCrowns, own, opponents } = battle;
  return (
    <li className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
      <p className="font-semibold">
        {`${RESULTS[result]} ${String(ownCrowns)}–${String(opponentCrowns)}, ${ukDateTime(time)}, ${MODES[mode]}`}
      </p>
      <DeckLine label="You" cards={own} />
      {opponents.map((cards, i) => (
        <DeckLine key={i} label="Opponent" cards={cards} />
      ))}
    </li>
  );
}

interface Props {
  claim: string;
  deck: string | null;
  page: number;
}

/** Exactly the battles behind a claim, newest first (FR-023). */
export function BattlesScreen({ claim, deck, page }: Props) {
  const { state, retry } = useApi(battlesUrl(claim, deck, page), isEvidence);
  const link = "flex min-h-11 items-center underline";
  return (
    <>
      <h2 className="text-lg font-bold">The battles behind a figure</h2>
      <a href={deck === null ? DECK_DOCTOR_PATH : deckHref(deck)} className={`${link} text-sm`}>
        Back to the deck doctor
      </a>
      <Loading state={state} retry={retry}>
        {(evidence) => (
          <Panel title={claimTitle(evidence)}>
            <CardContent className="flex flex-col gap-3">
              <p>{`${battlesText(evidence.total)}, newest first${evidence.pages > 1 ? `. Page ${String(evidence.page)} of ${String(evidence.pages)}` : ""}.`}</p>
              {evidence.deck && <p>{`With one deck: ${cardNames(evidence.deck)}.`}</p>}
              <ul className="flex flex-col divide-y divide-border">
                {evidence.battles.map((battle, i) => (
                  <Battle key={i} battle={battle} />
                ))}
              </ul>
              <div className="flex gap-6 font-semibold">
                {evidence.page > 1 && (
                  <a href={battlesHref(claim, deck, evidence.page - 1)} className={link}>
                    Newer battles
                  </a>
                )}
                {evidence.page < evidence.pages && (
                  <a href={battlesHref(claim, deck, evidence.page + 1)} className={link}>
                    Older battles
                  </a>
                )}
              </div>
            </CardContent>
          </Panel>
        )}
      </Loading>
    </>
  );
}
