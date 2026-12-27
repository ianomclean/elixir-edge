import { Panel } from "@/components/today/Panel";
import { CardContent } from "@/components/ui/card";
import type { Levels } from "@/lib/deck-doctor";
import { plural } from "@/lib/format";
import { Sample, TooFew } from "./Sample";

type Shown = Extract<Levels, { status: "ok" }>;

const GROUPS: Record<Shown["groups"][number]["group"], string> = {
  under: "Your cards lower",
  even: "About even",
  over: "Your cards higher",
};

function averageText(gap: number): string {
  const shown = Math.abs(gap).toFixed(1);
  if (shown === "0.0") return "about the same level as your opponents'";
  return `${shown} levels ${gap < 0 ? "below" : "above"} your opponents'`;
}

/** Wins and losses by which side's cards were higher (FR-011). Counts, with n beside them. */
export function LevelsPanel({ levels }: { levels: Levels }) {
  return (
    <Panel title="Card levels">
      <CardContent className="flex flex-col gap-3">
        {levels.status === "too_few" ? (
          <p>
            <TooFew {...levels} />
          </p>
        ) : (
          <>
            <p>
              On average your cards are <strong>{averageText(levels.averageGap)}</strong>,{" "}
              <Sample battles={levels.battles} claim={levels.claim} />.
            </p>
            <ul className="flex flex-col gap-2">
              {levels.groups.map(({ group, wins, losses, draws, battles, claim }) => (
                <li key={group}>
                  {`${GROUPS[group]}: `}
                  {battles === 0 ? (
                    "no battles"
                  ) : (
                    <>
                      <strong>
                        {[
                          plural(wins, "win", "wins"),
                          plural(losses, "loss", "losses"),
                          ...(draws > 0 ? [plural(draws, "draw", "draws")] : []),
                        ].join(", ")}
                      </strong>
                      , <Sample battles={battles} claim={claim} />
                    </>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground">
              Half a level or more counts as lower or higher. Levels are measured from each card's
              own maximum.
            </p>
          </>
        )}
      </CardContent>
    </Panel>
  );
}
