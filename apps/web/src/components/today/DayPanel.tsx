import type { Today } from "@/lib/use-today";
import { plural } from "@/lib/format";
import type { Loaded } from "./Panel";

const [SIZE, STROKE] = [100, 12];
const RADIUS = (SIZE - STROKE) / 2;
const LENGTH = 2 * Math.PI * RADIUS;
/** Between two parts of the ring. */
const GAP = 3;

/** The parts of the ring, clockwise from the top. The figures are in the text. */
function Ring({ parts }: { parts: { n: number; className: string }[] }) {
  const total = parts.reduce((sum, { n }) => sum + n, 0);
  const shown = parts.filter(({ n }) => n > 0);
  const gap = shown.length > 1 ? GAP : 0;
  return (
    <svg viewBox={`0 0 ${String(SIZE)} ${String(SIZE)}`} aria-hidden="true" className="w-full">
      {shown.map(({ n, className }, i) => {
        const before = shown.slice(0, i).reduce((sum, part) => sum + part.n, 0);
        const length = (LENGTH * n) / total - gap;
        return (
          <circle
            key={className}
            data-testid="ring"
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            strokeWidth={STROKE}
            strokeDasharray={`${String(length)} ${String(LENGTH - length)}`}
            strokeDashoffset={-((LENGTH * before) / total + gap / 2)}
            transform={`rotate(-90 ${String(SIZE / 2)} ${String(SIZE / 2)})`}
            className={`fill-none ${className}`}
          />
        );
      })}
    </svg>
  );
}

/** Wins and losses since midnight UK time, and any draws (FR-028). */
export function DayRecord({ record }: { record: Loaded<Today["record"]> }) {
  const { wins, losses, draws, battles } = record;
  if (battles === 0) return <p>No battles yet today</p>;
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <div className="relative w-28 max-w-full">
        <Ring
          parts={[
            { n: wins, className: "stroke-win" },
            { n: losses, className: "stroke-loss" },
            { n: draws, className: "stroke-muted-foreground" },
          ]}
        />
        <span
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center font-display text-2xl"
        >
          {`${String(wins)}–${String(losses)}`}
        </span>
      </div>
      <p className="text-sm">
        {[
          `${String(wins)} won`,
          `${String(losses)} lost`,
          ...(draws > 0 ? [`${String(draws)} drawn`] : []),
          plural(battles, "battle", "battles"),
        ].join(" · ")}
      </p>
    </div>
  );
}
