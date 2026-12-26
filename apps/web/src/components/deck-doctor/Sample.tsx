import { battlesText } from "@/lib/deck-doctor";

/** The sample size beside every figure (FR-006): "n=14". */
export function Sample({ battles }: { battles: number }) {
  return <span className="whitespace-nowrap">{`n=${String(battles)}`}</span>;
}

/** Said in place of a figure below its minimum sample (FR-006). */
export function TooFew({ battles, needed }: { battles: number; needed: number }) {
  return <span>{`${String(battles)} of the ${battlesText(needed)} needed`}</span>;
}
