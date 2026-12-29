import type { LadderView, TrendPoint } from "@/lib/deck-doctor";
import { TooFew } from "./Sample";

type Point = Extract<TrendPoint, { status: "ok" }> & { x: number };

const [WIDTH, HEIGHT, PAD] = [90, 32, 4];
/** The least the line's height stands for, so that a few points don't look like a cliff. */
const MIN_SPAN = 20;

/** The points in runs, so that no line is drawn over a day with too few battles. */
function runsOf(points: LadderView["trend"]): Point[][] {
  const runs: Point[][] = [[]];
  points.forEach((point, i) => {
    if (point.status === "too_few") runs.push([]);
    else runs.at(-1)?.push({ ...point, x: PAD + (i * (WIDTH - 2 * PAD)) / (points.length - 1) });
  });
  return runs.filter((run) => run.length > 0);
}

/**
 * The win rate over the last 10 days (FR-009), with the fewest and most battles behind a point. Each
 * point's own figures are in the list the tile opens, so the drawing itself is hidden from screen readers.
 */
export function TrendLine({ points }: { points: LadderView["trend"] }) {
  const runs = runsOf(points);
  const shown = runs.flat();
  if (shown.length === 0) {
    return (
      <TooFew
        battles={Math.max(...points.map((p) => p.battles))}
        needed={Math.max(...points.map((p) => ("needed" in p ? p.needed : 0)))}
      />
    );
  }
  const rates = shown.map((p) => p.winPercent);
  const middle = (Math.min(...rates) + Math.max(...rates)) / 2;
  const span = Math.max(MIN_SPAN, Math.max(...rates) - Math.min(...rates));
  const y = ({ winPercent }: Point) =>
    HEIGHT / 2 - ((winPercent - middle) / span) * (HEIGHT - 2 * PAD);
  const sizes = shown.map((p) => p.battles);
  const [least, most] = [Math.min(...sizes), Math.max(...sizes)];
  return (
    <>
      <svg
        viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
        aria-hidden="true"
        className="w-full fill-none stroke-win stroke-2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {runs.map((run) => {
          const [first] = run;
          const last = run.at(-1);
          if (!first || !last) return null;
          return (
            <g key={first.day}>
              {run.length > 1 && (
                <polyline points={run.map((p) => `${String(p.x)},${String(y(p))}`).join(" ")} />
              )}
              <circle cx={last.x} cy={y(last)} r="2.5" className="fill-win stroke-none" />
            </g>
          );
        })}
      </svg>
      <span>
        {least === most
          ? `${String(least)} battles`
          : `${String(least)} to ${String(most)} battles`}
      </span>
    </>
  );
}
