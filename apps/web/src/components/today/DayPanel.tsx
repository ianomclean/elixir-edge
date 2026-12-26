import { plural } from "@/lib/format";
import type { Today } from "@/lib/use-today";
import { Figure } from "./Figure";
import type { Loaded } from "./Panel";

const NUMBER = new Intl.NumberFormat("en-GB");

function change(since: number | null): string {
  if (since === null) return "Change since midnight not available";
  if (since === 0) return "No change since midnight";
  return `${since > 0 ? "Up" : "Down"} ${NUMBER.format(Math.abs(since))} since midnight`;
}

/** Current trophies and the change since midnight UK time (FR-007). */
export function Trophies({ trophies }: { trophies: Loaded<Today["trophies"]> }) {
  return (
    <>
      <Figure>{`${NUMBER.format(trophies.trophies)} trophies`}</Figure>
      <p>{change(trophies.change)}</p>
    </>
  );
}

/** Wins, losses and any draws since midnight UK time, with the number of battles (FR-008). */
export function DayRecord({ record }: { record: Loaded<Today["record"]> }) {
  const { wins, losses, draws, battles } = record;
  if (battles === 0) return <Figure>No battles yet today</Figure>;
  const parts = [
    plural(wins, "win", "wins"),
    plural(losses, "loss", "losses"),
    ...(draws > 0 ? [plural(draws, "draw", "draws")] : []),
  ];
  return (
    <>
      <Figure>{parts.join(", ")}</Figure>
      <p>{`${plural(battles, "battle", "battles")} since midnight`}</p>
    </>
  );
}
