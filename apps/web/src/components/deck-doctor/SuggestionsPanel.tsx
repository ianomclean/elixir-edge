import { Panel } from "@/components/today/Panel";
import { CardContent } from "@/components/ui/card";
import { battlesHref, battlesText, type Suggestions } from "@/lib/deck-doctor";
import { Sample } from "./Sample";

interface Props {
  deck: string;
  suggestions: Suggestions;
}

/** At most three fixed sentences, each linked to the battles behind its figures (FR-013, FR-023). */
export function SuggestionsPanel({ deck, suggestions }: Props) {
  const { battles, claim, items } = suggestions;
  return (
    <Panel title="Suggestions">
      <CardContent>
        {items.length === 0 ? (
          <p>
            No weakness found in the {battlesText(battles)} checked (
            <Sample battles={battles} claim={claim} />
            ).
          </p>
        ) : (
          <ol className="flex flex-col divide-y divide-border">
            {items.map(({ text, evidence }) => (
              <li key={text} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                <p>{text}</p>
                {evidence.map(({ label, claim: name, scope, battles: n }) => (
                  <a
                    key={name}
                    href={battlesHref(name, scope === "deck" ? deck : null)}
                    className="flex min-h-6 items-center text-sm underline"
                  >
                    {`${label}, n=${String(n)}`}
                  </a>
                ))}
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Panel>
  );
}
