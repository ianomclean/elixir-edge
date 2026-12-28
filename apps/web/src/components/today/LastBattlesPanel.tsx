import type { Today } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import type { Loaded } from "./Panel";

// The word carries the meaning; the border style only helps the eye (FR-009).
const CHIPS = {
  win: { text: "Win", className: "border-solid font-bold" },
  loss: { text: "Loss", className: "border-dashed" },
  draw: { text: "Draw", className: "border-dotted" },
};

/** The owner's 5 most recent battles, newest first (FR-009). */
export function LastBattlesPanel({ battles }: { battles: Loaded<Today["lastBattles"]> }) {
  if (battles.battles.length === 0) return <p>No battles stored yet</p>;
  return (
    <>
      <ol className="flex flex-wrap gap-2">
        {battles.battles.map(({ result }, i) => (
          <li
            key={i}
            className={cn("rounded-full border border-current px-3 py-1", CHIPS[result].className)}
          >
            {CHIPS[result].text}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">Newest first</p>
    </>
  );
}
