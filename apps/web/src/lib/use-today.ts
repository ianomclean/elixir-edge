import { useCallback, useEffect, useState } from "react";
// Types only: the Worker validates the response against this contract before sending it, so Zod
// isn't shipped to the phone (specs/003-today-screen research.md R11).
import type { PanelName, Today } from "../../../api/src/today/contract";

export type { PanelName, Today } from "../../../api/src/today/contract";

/** Long enough for a slow phone; then the screen says it can't load. */
const TIMEOUT_MS = 15_000;

const PANELS: PanelName[] = [
  "war",
  "race",
  "trophies",
  "record",
  "lastBattles",
  "nemesis",
  "ukRank",
  "headline",
];

/** Enough to render safely: an error page or an older API must not be shown as figures. */
function isToday(value: unknown): value is Today {
  if (typeof value !== "object" || value === null) return false;
  const body = value as Record<string, unknown>;
  return (
    typeof body.generatedAt === "string" &&
    PANELS.every((name) => {
      const panel = body[name];
      return typeof panel === "object" && panel !== null && "status" in panel;
    })
  );
}

export type TodayState =
  | { status: "loading" }
  | { status: "failed" }
  /** `loadedAt`: the device's clock when `today` arrived, for measuring elapsed time only. */
  | { status: "loaded"; today: Today; loadedAt: number };

/**
 * The Today screen's data: loaded on opening and whenever the viewer returns to the screen. A
 * failed load replaces the figures, so old ones are never shown as if they were current (FR-013).
 */
export function useToday(): { state: TodayState; retry: () => void } {
  const [state, setState] = useState<TodayState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    // Aborted when a newer load starts, so an old answer can't replace a newer one.
    const controller = new AbortController();
    const load = async (): Promise<TodayState> => {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(TIMEOUT_MS)]);
        const res = await fetch("/api/today", { signal });
        const body: unknown = res.ok ? await res.json() : null;
        return isToday(body)
          ? { status: "loaded", today: body, loadedAt: Date.now() }
          : { status: "failed" };
      } catch {
        return { status: "failed" };
      }
    };
    void load().then((next) => {
      if (!controller.signal.aborted) setState(next);
    });
    return () => {
      controller.abort();
    };
  }, [attempt]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") retry();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) retry();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [retry]);

  return { state, retry };
}

/** How often the time left is worked out again. */
const TICK_MS = 15_000;

/**
 * The time now by the server's clock: its time when it answered plus the time since, so a wrong
 * device clock doesn't matter. The device's own time until an answer arrives.
 */
export function useServerNow(state: TodayState): Date {
  const [deviceNow, setDeviceNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setDeviceNow(Date.now());
    }, TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);
  if (state.status !== "loaded") return new Date(deviceNow);
  const elapsed = Math.max(0, deviceNow - state.loadedAt);
  return new Date(Date.parse(state.today.generatedAt) + elapsed);
}
