import { plural } from "@/lib/format";
import type { Today } from "@/lib/use-today";
import { Arrow } from "./Arrow";
import type { Loaded } from "./Panel";

type UkRank = Loaded<Today["ukRank"]>;
type Movement = Extract<UkRank, { status: "ok" }>["movement"];

function MovementToday({ movement }: { movement: Movement }) {
  if (movement === null) return <>Movement since midnight not available</>;
  switch (movement.direction) {
    case "same":
      return <>No change since midnight</>;
    case "new":
      return <>New on the list since midnight</>;
    default:
      return (
        <>
          <Arrow direction={movement.direction} />
          {` ${plural(movement.places, "place", "places")} since midnight`}
        </>
      );
  }
}

/** The clan's place in the UK clan ranking and its movement today (FR-037; F3 FR-012). */
export function UkRankPanel({ ukRank }: { ukRank: UkRank }) {
  if (ukRank.status === "not_listed") {
    return <p className="font-semibold">{`Not in the UK top ${String(ukRank.clansListed)}`}</p>;
  }
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
      <p className="font-display text-3xl leading-none">{`#${String(ukRank.rank)}`}</p>
      <p className="text-sm font-semibold">
        <MovementToday movement={ukRank.movement} />
      </p>
    </div>
  );
}
