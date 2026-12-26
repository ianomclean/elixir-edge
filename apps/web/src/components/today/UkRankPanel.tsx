import { ordinal } from "@/lib/format";
import type { Today } from "@/lib/use-today";
import { Figure } from "./Figure";
import type { Loaded } from "./Panel";

type UkRank = Loaded<Today["ukRank"]>;
type Movement = Extract<UkRank, { status: "ok" }>["movement"];

function movementText(movement: Movement): string {
  switch (movement?.direction) {
    case undefined:
      return "Movement since midnight not available";
    case "up":
      return `Up ${String(movement.places)} since midnight`;
    case "down":
      return `Down ${String(movement.places)} since midnight`;
    case "same":
      return "No change since midnight";
    case "new":
      return "New on the list since midnight";
  }
}

/** The clan's place in the UK clan ranking and its movement today (FR-012). */
export function UkRankPanel({ ukRank }: { ukRank: UkRank }) {
  if (ukRank.status === "not_listed") {
    return <Figure>{`Not in the UK top ${String(ukRank.clansListed)}`}</Figure>;
  }
  return (
    <>
      <Figure>{`${ordinal(ukRank.rank)} in the UK`}</Figure>
      <p>{movementText(ukRank.movement)}</p>
    </>
  );
}
