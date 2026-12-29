import { useId, type ReactNode } from "react";
import { Card, CardTitle } from "@/components/ui/card";
import { ukTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Reveal } from "./Reveal";

interface Props {
  title: string;
  /** Whether the title is a big name of its own, in the display font. */
  display?: boolean;
  /** Beside the title, or under it when there is no room. */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** A titled panel of either screen (specs/006-deck-doctor-v2 FR-001). */
export function Panel({ title, display = false, aside, className, children }: Props) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn("min-w-0", className)}>
      <Card className="h-full gap-3 border-0 p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <CardTitle
            id={id}
            className={display ? "font-display text-2xl font-normal" : "text-base font-bold"}
          >
            {title}
          </CardTitle>
          {aside}
        </div>
        {children}
      </Card>
    </section>
  );
}

export function OutOfDate() {
  return (
    <span className="rounded-sm border border-current px-1.5 py-0.5 text-xs font-semibold">
      Out of date
    </span>
  );
}

interface FetchedAtProps {
  fetchedAt?: string | undefined;
  stale?: boolean | undefined;
  /** The server's time. */
  now: Date;
}

/** When a panel's figures were fetched, behind a tap. That they are old always shows (FR-003). */
export function FetchedAt({ fetchedAt, stale = false, now }: FetchedAtProps) {
  return (
    <>
      {stale && <OutOfDate />}
      {fetchedAt !== undefined && (
        <Reveal label="When was this fetched?">{`Fetched ${ukTime(fetchedAt, now)}`}</Reveal>
      )}
    </>
  );
}
