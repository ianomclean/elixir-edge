import type { Today } from "@/lib/use-today";
import { cn } from "@/lib/utils";

type Bars = Extract<Today["race"], { status: "ok" }>["bars"];

const NUMBER = new Intl.NumberFormat("en-GB");

/** Each clan's fame, in race order and on one scale from 0 to the highest (FR-027). */
export function FameBars({ bars }: { bars: Bars }) {
  const highest = Math.max(1, ...bars.map((b) => b.fame));
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-bold">Fame</h3>
      <ol aria-label="Fame" className="flex flex-col gap-2 text-sm">
        {bars.map(({ name, fame, own }, i) => (
          <li key={i} className="flex flex-col gap-1">
            <span className={cn("flex justify-between gap-3", own && "font-bold text-gold")}>
              <span className="min-w-0 truncate">{own ? "Your clan" : name}</span>
              <span>{NUMBER.format(fame)}</span>
            </span>
            <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-inset">
              <span
                data-testid="fame"
                className={cn("block h-full rounded-full", own ? "bg-gold" : "bg-muted-foreground")}
                style={{ width: `${String((100 * fame) / highest)}%` }}
              />
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
