import { Panel } from "@/components/today/Panel";
import { CardContent } from "@/components/ui/card";
import { cardName, elixirText, type ElixirComparison } from "@/lib/deck-doctor";
import { ukLongDate } from "@/lib/format";
import { Sample } from "./Sample";

/** The deck's average elixir beside top players' decks with its win condition (FR-010, FR-021). */
export function ElixirPanel({ elixir }: { elixir: ElixirComparison }) {
  const { battles, claim, sample, topPlayers } = elixir;
  return (
    <Panel title="Elixir">
      <CardContent className="flex flex-col gap-3">
        <p>
          <strong>{elixirText(elixir)}</strong>, <Sample battles={battles} claim={claim} />
        </p>
        {topPlayers.length === 0 ? (
          <p>No win condition to compare with top players' decks.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {topPlayers.map((top) => (
              <li key={top.card.id}>
                {`${cardName(top.card)}: `}
                {"average" in top ? (
                  <>
                    top players average <strong>{top.average.toFixed(1)}</strong>
                    {`, n=${String(top.decks)} top-player ${top.decks === 1 ? "deck" : "decks"}`}
                  </>
                ) : (
                  "no top-player decks to compare"
                )}
              </li>
            ))}
          </ul>
        )}
        {sample && topPlayers.length > 0 && (
          <p>
            {`Top players' decks from ${ukLongDate(sample.sampledAt)}.`}
            {sample.outOfDate && <strong> Out of date.</strong>}
          </p>
        )}
      </CardContent>
    </Panel>
  );
}
