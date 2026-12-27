import { useEffect, useState } from "react";
// Types only: the Worker validates the response against this contract before sending it, so Zod
// isn't shipped to the phone (specs/003-today-screen research.md R11).
import type { PanelName, Today } from "../../../api/src/today/contract";
import { useApi, type ApiState } from "./use-api";

export type { PanelName, Today } from "../../../api/src/today/contract";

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

export type TodayState = ApiState<Today>;

/** The Today screen's data (specs/003-today-screen FR-013). */
export const useToday = () => useApi("/api/today", isToday);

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
  return new Date(Date.parse(state.data.generatedAt) + elapsed);
}
