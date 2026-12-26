import { useId, type ReactNode } from "react";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { ukTime } from "@/lib/format";

/** The states every panel can be in besides its own. */
interface NoFigures {
  status: "loading" | "no_data" | "error";
}

/** What a panel shows: its part of the response, or the state of the whole load. */
export type PanelData<T> = T | NoFigures;

/** The panel's own states, where it has something to say. */
export type Loaded<T> = Exclude<T, NoFigures>;

const hasFigures = <T extends { status: string }>(data: PanelData<T>): data is Loaded<T> =>
  data.status !== "loading" && data.status !== "no_data" && data.status !== "error";

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <Card className="gap-3 p-4">
        <CardTitle id={id}>{title}</CardTitle>
        {children}
      </Card>
    </section>
  );
}

interface PanelBodyProps<T> {
  data: PanelData<T>;
  /** The server's time, for showing fetch times. */
  now: Date;
  /** Said when nothing has been stored yet, e.g. "No race data yet." */
  empty: string;
  children: (data: Loaded<T>) => ReactNode;
}

/** A panel's figures with when they were fetched, or why there are none (FR-011). */
export function PanelBody<T extends { status: string }>(props: PanelBodyProps<T>) {
  const { data, now, empty, children } = props;
  if (!hasFigures(data)) {
    const text = { loading: "Loading…", no_data: empty, error: "Can't load this right now." };
    return (
      <CardContent className="text-muted-foreground">
        {text[(data as NoFigures).status]}
      </CardContent>
    );
  }
  return (
    <CardContent className="flex flex-col gap-2">
      {children(data)}
      <Freshness data={data} now={now} />
    </CardContent>
  );
}

function Freshness({ data, now }: { data: object; now: Date }) {
  const { fetchedAt, stale } = data as { fetchedAt?: string; stale?: boolean };
  if (fetchedAt === undefined && !stale) return null;
  return (
    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      {fetchedAt !== undefined && <span>{`Fetched ${ukTime(fetchedAt, now)}`}</span>}
      {stale && (
        <span className="rounded-sm border border-current px-1.5 py-0.5 font-semibold">
          Out of date
        </span>
      )}
    </p>
  );
}
