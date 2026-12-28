import type { ReactNode } from "react";
import { FetchedAt, Panel } from "@/components/Panel";

/** The states every panel can be in besides its own. */
interface NoFigures {
  status: "loading" | "no_data" | "error";
}

/** What a panel shows: its part of the response, or the state of the whole load. */
export type PanelData<T> = T | NoFigures;

/** The panel's own states, where it has something to say. */
export type Loaded<T> = Exclude<T, NoFigures>;

export const hasFigures = <T extends { status: string }>(data: PanelData<T>): data is Loaded<T> =>
  data.status !== "loading" && data.status !== "no_data" && data.status !== "error";

interface FiguresProps<T> {
  data: PanelData<T>;
  /** Said when nothing has been stored yet, e.g. "No race data yet." */
  empty: string;
  children: (data: Loaded<T>) => ReactNode;
}

/** What `children` makes of the data, or why there is none (F3 FR-011). */
export function Figures<T extends { status: string }>({ data, empty, children }: FiguresProps<T>) {
  if (hasFigures(data)) return <>{children(data)}</>;
  const text = { loading: "Loading…", no_data: empty, error: "Can't load this right now." };
  return <p className="text-sm text-muted-foreground">{text[(data as NoFigures).status]}</p>;
}

/** When the data was fetched, behind a tap, and always whether it is out of date. */
export function Fetched({ data, now }: { data: { status: string }; now: Date }) {
  const { fetchedAt, stale } = data as { fetchedAt?: string; stale?: boolean };
  return <FetchedAt fetchedAt={fetchedAt} stale={stale} now={now} />;
}

interface Props<T> extends FiguresProps<T> {
  title: string;
  /** The server's time, for showing fetch times. */
  now: Date;
}

/** One panel over one part of the response. */
export function TodayPanel<T extends { status: string }>({ title, now, ...figures }: Props<T>) {
  return (
    <Panel title={title} className="h-full" aside={<Fetched data={figures.data} now={now} />}>
      <Figures {...figures} />
    </Panel>
  );
}
