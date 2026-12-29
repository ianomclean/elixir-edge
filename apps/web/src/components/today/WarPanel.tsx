import { Panel } from "@/components/Panel";
import { Reveal } from "@/components/Reveal";
import { ordinal, plural, timeLeft, ukTime } from "@/lib/format";
import type { Today } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import { FameBars } from "./FameBars";
import { Fetched, Figures, hasFigures, type Loaded, type PanelData } from "./Panel";

const NOTHING_TO_COUNT = {
  training: "No war today",
  no_race: "The clan is not in a river race.",
  not_in_race: "No war data for this player in the current race.",
  waiting: "The war day has ended. Waiting for the next update.",
};

/** The 4 decks of a war day: how many are played, not which (FR-027). */
function DeckTiles({ played }: { played: number }) {
  return (
    <ol aria-label="War decks today" className="grid grid-cols-4 gap-2">
      {[1, 2, 3, 4].map((n) => (
        <li
          key={n}
          className={cn(
            "flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-xs font-semibold",
            n <= played ? "bg-inset text-muted-foreground" : "bg-gold text-ink",
          )}
        >
          <span aria-hidden="true" className="font-display text-xl leading-none font-normal">
            {n}
          </span>
          <span>{n <= played ? "Played" : "To play"}</span>
        </li>
      ))}
    </ol>
  );
}

function War({ war, now }: { war: Loaded<Today["war"]>; now: Date }) {
  const left = war.status === "war_day" ? Date.parse(war.endsAt) - now.getTime() : 0;
  if (war.status !== "war_day" || left <= 0) {
    const status = war.status === "war_day" ? "waiting" : war.status;
    return <p className="font-semibold">{NOTHING_TO_COUNT[status]}</p>;
  }
  return (
    <>
      <div className="flex flex-wrap items-center">
        <p className="font-semibold">
          {`Ends in ${left < 60_000 ? "" : "about "}${timeLeft(left)}`}
        </p>
        <Reveal label="When does it end?">
          {`The war day ends about ${ukTime(war.endsAt, now)}`}
        </Reveal>
      </div>
      <DeckTiles played={4 - war.decksLeft} />
    </>
  );
}

/** The decks left and the clan's place, in one line. */
function Summary({ war, race, now }: { war: Props["war"]; race: Props["race"]; now: Date }) {
  const parts: string[] = [];
  if (war.status === "war_day" && Date.parse(war.endsAt) > now.getTime()) {
    parts.push(
      `${war.decksLeft === 0 ? "No war decks" : plural(war.decksLeft, "war deck", "war decks")} left today.`,
    );
  }
  if (race.status === "ok") {
    parts.push(
      `Clan is ${race.joint ? "joint " : ""}${ordinal(race.position)} of ${String(race.clans)} in the river race`,
    );
  } else if (race.status === "not_moving") {
    parts.push("The race hasn't started moving yet");
  }
  return parts.length > 0 && <p className="text-sm">{parts.join(" ")}</p>;
}

interface Props {
  war: PanelData<Today["war"]>;
  race: PanelData<Today["race"]>;
  now: Date;
}

/** The war day, the owner's decks and the race (FR-027). */
export function WarPanel({ war, race, now }: Props) {
  // Both come from the same snapshot, so one fetch time and one reason for no figures are enough.
  const sameReason = war.status === race.status && !hasFigures(race);
  return (
    <Panel title="Clan war" aside={<Fetched data={hasFigures(war) ? war : race} now={now} />}>
      <Figures data={war} empty="No race data yet.">
        {(data) => <War war={data} now={now} />}
      </Figures>
      <Summary war={war} race={race} now={now} />
      {!sameReason && race.status !== "no_race" && (
        <Figures<Exclude<Today["race"], { status: "no_race" }>>
          data={race}
          empty="No race data yet."
        >
          {(data) => <FameBars bars={data.bars} />}
        </Figures>
      )}
    </Panel>
  );
}
