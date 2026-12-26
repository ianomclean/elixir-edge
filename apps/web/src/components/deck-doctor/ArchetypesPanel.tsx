import { Panel } from "@/components/today/Panel";
import { CardContent } from "@/components/ui/card";
import { cardName, type Archetype } from "@/lib/deck-doctor";
import { Sample, TooFew } from "./Sample";

const MIN_BATTLES = 4;

/** The owner's win rate against each win condition, the lowest first (FR-009). */
export function ArchetypesPanel({ archetypes }: { archetypes: Archetype[] }) {
  return (
    <Panel title="Archetypes you face">
      <CardContent>
        {archetypes.length === 0 ? (
          <p>
            <TooFew battles={0} needed={MIN_BATTLES} /> against any one archetype.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {archetypes.map((entry) => (
              <li key={entry.archetype?.id ?? "none"}>
                {`${entry.archetype ? cardName(entry.archetype) : "No listed win condition"}: `}
                {entry.status === "ok" ? (
                  <>
                    <strong>{`${String(entry.winPercent)}% won`}</strong>,{" "}
                    <Sample battles={entry.battles} />
                  </>
                ) : (
                  <TooFew {...entry} />
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Panel>
  );
}
