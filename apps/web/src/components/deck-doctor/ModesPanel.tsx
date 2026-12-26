import { Panel } from "@/components/today/Panel";
import { CardContent } from "@/components/ui/card";
import { MODES, type DeckView } from "@/lib/deck-doctor";
import { Sample, TooFew } from "./Sample";

/** The deck's win rate in each mode (FR-007). */
export function ModesPanel({ modes }: { modes: DeckView["modes"] }) {
  return (
    <Panel title="Win rate by mode">
      <CardContent>
        <ul className="flex flex-col gap-2">
          {modes.map((mode) => (
            <li key={mode.mode}>
              {`${MODES[mode.mode]}: `}
              {mode.status === "ok" ? (
                <>
                  <strong>{`${String(mode.winPercent)}%`}</strong>,{" "}
                  <Sample battles={mode.battles} />
                </>
              ) : (
                <TooFew {...mode} />
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Panel>
  );
}
