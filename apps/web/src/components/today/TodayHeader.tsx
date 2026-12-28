import { ScreenTitle } from "@/components/Layout";
import { ukWeekday } from "@/lib/format";
import type { Today } from "@/lib/use-today";
import { Arrow } from "./Arrow";
import { Fetched, Figures, type Loaded, type PanelData } from "./Panel";

const NUMBER = new Intl.NumberFormat("en-GB");

function Change({ since }: { since: number | null }) {
  if (since === null) return <>Change today not available</>;
  if (since === 0) return <>No change today</>;
  return (
    <>
      <Arrow direction={since > 0 ? "up" : "down"} />
      {` ${NUMBER.format(Math.abs(since))} trophies today`}
    </>
  );
}

function Trophies({ trophies }: { trophies: Loaded<Today["trophies"]> }) {
  return (
    <>
      <p className="font-display text-3xl leading-none text-gold">
        {NUMBER.format(trophies.trophies)}
        <span className="sr-only"> trophies</span>
      </p>
      <p className="text-sm font-semibold">
        <Change since={trophies.change} />
      </p>
    </>
  );
}

interface Props {
  trophies: PanelData<Today["trophies"]>;
  now: Date;
}

/** The date, the title, and the owner's trophies (FR-026). */
export function TodayHeader({ trophies, now }: Props) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-muted-foreground">{ukWeekday(now)}</p>
        <div className="flex flex-wrap items-center">
          <ScreenTitle>Today</ScreenTitle>
          <Fetched data={trophies} now={now} />
        </div>
      </div>
      <div className="ml-auto text-right">
        <Figures data={trophies} empty="No trophy data yet.">
          {(data) => <Trophies trophies={data} />}
        </Figures>
      </div>
    </header>
  );
}
