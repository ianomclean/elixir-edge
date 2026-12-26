import { Panel } from "@/components/today/Panel";
import { CardContent } from "@/components/ui/card";
import { cardName, type CardsPanel as Cards } from "@/lib/deck-doctor";
import { plural } from "@/lib/format";
import { Sample, TooFew } from "./Sample";

/** The opponent cards the owner loses to more often than overall (FR-008). */
export function CardsPanel({ cards: panel }: { cards: Cards }) {
  return (
    <Panel title="Cards you lose to">
      <CardContent className="flex flex-col gap-3">
        {panel.status === "too_few" ? (
          <p>
            No card has been in enough of your battles: the most met is at <TooFew {...panel} />.
          </p>
        ) : (
          <Judged {...panel} />
        )}
      </CardContent>
    </Panel>
  );
}

function Judged({ overall, cards, unjudged }: Extract<Cards, { status: "ok" }>) {
  const overallText = `${String(overall.lossPercent)}% overall`;
  return (
    <>
      {cards.length === 0 ? (
        <p>
          No card is above your loss rate of {overallText} (
          <Sample {...overall} />
          ).
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {cards.map(({ card, lossPercent, battles, claim }) => (
            <li key={card.id}>
              You lose <strong>{`${String(lossPercent)}%`}</strong> when they have{" "}
              <strong>{cardName(card)}</strong> (<Sample battles={battles} claim={claim} />) vs{" "}
              {overallText} (
              <Sample {...overall} />)
            </li>
          ))}
        </ul>
      )}
      {unjudged.cards > 0 && (
        <p className="text-muted-foreground">
          {`${plural(unjudged.cards, "other card has", "other cards have")} been met too few times to judge: at most ${String(unjudged.mostBattles)} of the ${String(unjudged.needed)} battles needed.`}
        </p>
      )}
    </>
  );
}
