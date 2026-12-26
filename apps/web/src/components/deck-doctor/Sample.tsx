import { createContext, use } from "react";
import { battlesHref, battlesText } from "@/lib/deck-doctor";

/** The deck whose view is shown, so its claims open its battles only. Null for all decks. */
export const DeckContext = createContext<string | null>(null);

interface SampleProps {
  battles: number;
  /** Names the battles counted (FR-023). */
  claim: string;
  /** Default: the deck shown. */
  deck?: string | null;
}

/** The sample size beside every figure (FR-006), "n=14", linked to those battles (FR-023). */
export function Sample({ battles, claim, deck }: SampleProps) {
  const shown = use(DeckContext);
  return (
    <a
      href={battlesHref(claim, deck === undefined ? shown : deck)}
      className="inline-block min-h-6 whitespace-nowrap underline"
    >
      {`n=${String(battles)}`}
      <span className="sr-only">: see these battles</span>
    </a>
  );
}

/** Said in place of a figure below its minimum sample (FR-006). */
export function TooFew({ battles, needed }: { battles: number; needed: number }) {
  return <span>{`${String(battles)} of the ${battlesText(needed)} needed`}</span>;
}
