import type { ReactNode } from "react";
import { Panel } from "@/components/today/Panel";
import { CardContent } from "@/components/ui/card";
import type { TimePattern } from "@/lib/deck-doctor";
import { hourText, SESSIONS } from "@/lib/deck-doctor";
import { Sample, TooFew } from "./Sample";

type Shown = Extract<TimePattern, { status: "ok" }>;
type Rate =
  | { status: "ok"; winPercent: number; battles: number; claim: string }
  | { status: "too_few"; battles: number; needed: number };

function WinRate({ label, rate }: { label: string; rate: Rate }) {
  return (
    <li>
      {`${label}: `}
      {rate.status === "ok" ? (
        <>
          <strong>{`${String(rate.winPercent)}% won`}</strong>, <Sample {...rate} />
        </>
      ) : (
        <TooFew {...rate} />
      )}
    </li>
  );
}

function Rates({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </div>
  );
}

function Tilt({ tilt, overall }: Pick<Shown, "tilt" | "overall">) {
  return (
    <p>
      {tilt.status === "ok" ? (
        <>
          You lose <strong>{`${String(tilt.lossPercent)}%`}</strong> (<Sample {...tilt} />) vs{" "}
          {`${String(overall.lossPercent)}% overall`} (<Sample {...overall} />)
        </>
      ) : (
        <TooFew {...tilt} />
      )}
    </p>
  );
}

/** When the owner wins and loses, over every battle of every type (FR-012). */
export function TimePanel({ time }: { time: TimePattern }) {
  return (
    <Panel title="When you play">
      <CardContent className="flex flex-col gap-4">
        {time.status === "too_few" ? (
          <p>
            <TooFew {...time} />
          </p>
        ) : (
          <>
            <p>
              Every battle you played, of any type, <Sample {...time} />.
            </p>
            <Rates title="By hour, UK time">
              <ul className="flex flex-col gap-2">
                {time.hours.map((rate) => (
                  <WinRate key={rate.hour} label={hourText(rate.hour)} rate={rate} />
                ))}
              </ul>
            </Rates>
            <Rates title="By battles in one sitting">
              <ul className="flex flex-col gap-2">
                {time.sessions.map((rate) => (
                  <WinRate key={rate.session} label={SESSIONS[rate.session]} rate={rate} />
                ))}
              </ul>
            </Rates>
            <Rates title="Straight after 3 or more losses in a row">
              <Tilt {...time} />
            </Rates>
          </>
        )}
      </CardContent>
    </Panel>
  );
}
