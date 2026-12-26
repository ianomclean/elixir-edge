import { timeLeft, ukTime } from "@/lib/format";
import type { Today } from "@/lib/use-today";
import type { Loaded } from "./Panel";
import { Figure } from "./Figure";

const Waiting = () => <p>The war day has ended. Waiting for the next update.</p>;

/** War decks left and when the war day ends (FR-003 to FR-005). */
export function WarPanel({ war, now }: { war: Loaded<Today["war"]>; now: Date }) {
  switch (war.status) {
    case "training":
      return <Figure>No war today</Figure>;
    case "no_race":
      return <p>The clan is not in a river race.</p>;
    case "not_in_race":
      return <p>No war data for this player in the current race.</p>;
    case "waiting":
      return <Waiting />;
    case "war_day": {
      const left = Date.parse(war.endsAt) - now.getTime();
      if (left <= 0) return <Waiting />;
      return (
        <>
          <Figure>
            {war.decksLeft === 0
              ? "No war decks left. All 4 are used."
              : `${String(war.decksLeft)} of 4 war decks left`}
          </Figure>
          <p>
            {`The war day ends about ${ukTime(war.endsAt, now)}, in ${left < 60_000 ? "" : "about "}${timeLeft(left)}.`}
          </p>
        </>
      );
    }
  }
}
