import { ordinal } from "@/lib/format";
import type { Today } from "@/lib/use-today";
import { Figure } from "./Figure";
import type { Loaded } from "./Panel";

/** The clan's position in the river race (FR-006). */
export function RacePanel({ race }: { race: Loaded<Today["race"]> }) {
  switch (race.status) {
    case "no_race":
      return <p>The clan is not in a river race.</p>;
    case "not_moving":
      return <p>The race hasn't started moving yet.</p>;
    case "ok":
      return (
        <Figure>
          {`${race.joint ? "Joint " : ""}${ordinal(race.position)} of ${String(race.clans)}`}
        </Figure>
      );
  }
}
