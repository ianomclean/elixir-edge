import { Panel } from "@/components/Panel";
import { Reveal } from "@/components/Reveal";
import { cardNames, type Card, type Chip } from "@/lib/deck-doctor";
import { cn } from "@/lib/utils";

const NAMES: Record<Chip["chip"], string> = {
  winCondition: "Win condition",
  smallSpell: "Small spell",
  bigSpell: "Big spell",
  airDefence: "Air defence",
  building: "Building",
};
const STATUSES = {
  met: { mark: "✓", words: "met", className: "border-good text-good" },
  gap: { mark: "!", words: "gap", className: "border-loss text-loss-text" },
  unknown: { mark: "?", words: "can't check", className: "border-muted-foreground" },
};

function nameOf({ chip, have, need, metBy }: Chip): string {
  if (chip === "airDefence")
    return `${NAMES[chip]} ${String(Math.min(have, need))} of ${String(need)}`;
  return `${NAMES[chip]}${metBy === "secondSmallSpell" ? " (second small spell)" : ""}`;
}

/** What the deck has and what it is missing, each with its cards behind a tap (FR-018). */
export function Chips({ chips, unclassified }: { chips: Chip[]; unclassified: Card[] }) {
  return (
    <Panel title="Deck check">
      <div className="flex flex-wrap gap-2">
        {chips.map((chip) => {
          const { mark, words, className } = STATUSES[chip.status];
          return (
            <Reveal
              key={chip.chip}
              label={`: ${words}`}
              className={cn("gap-1.5 rounded-full border-2 px-3 text-sm font-semibold", className)}
              trigger={
                <>
                  <span aria-hidden="true">{mark}</span>
                  <span>
                    {nameOf(chip)}
                    {chip.status === "unknown" && <span aria-hidden="true">: can't check</span>}
                  </span>
                </>
              }
            >
              {`${NAMES[chip.chip]}: `}
              {chip.cards.length > 0 ? cardNames(chip.cards) : "none of your cards"}
              {unclassified.length > 0 && `. Not on the card list yet: ${cardNames(unclassified)}`}
            </Reveal>
          );
        })}
      </div>
    </Panel>
  );
}
