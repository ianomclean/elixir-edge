import { createContext, use, type ReactNode } from "react";
import { battlesHref, battlesText, type Mode } from "@/lib/deck-doctor";

/** The deck and mode a tab's claims are about (specs/006-deck-doctor-v2 FR-006). */
export const ClaimContext = createContext<{ deck: string | null; mode: Mode["mode"] | null }>({
  deck: null,
  mode: null,
});

interface SampleProps {
  battles: number;
  /** Names the battles counted. */
  claim: string;
  /** Default: "14 battles". */
  children?: ReactNode;
}

/** The sample size beside every claim, linked to exactly those battles (FR-006, FR-007). */
export function Sample({ battles, claim, children }: SampleProps) {
  const about = use(ClaimContext);
  return (
    <a
      href={battlesHref({ claim, ...about })}
      className="inline-flex min-h-6 items-center underline underline-offset-2"
    >
      {children ?? battlesText(battles)}
    </a>
  );
}

/** In place of a figure below its minimum sample (FR-006). */
export function TooFew({ battles, needed }: { battles: number; needed: number }) {
  return <span>{`${String(battles)} of ${battlesText(needed)}`}</span>;
}
