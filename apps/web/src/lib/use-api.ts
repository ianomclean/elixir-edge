import { useCallback, useEffect, useState } from "react";

/** Long enough for a slow phone; then the screen says it can't load. */
const TIMEOUT_MS = 15_000;

export type ApiState<T> =
  | { status: "loading" }
  | { status: "failed" }
  /** `loadedAt`: the device's clock when `data` arrived, for measuring elapsed time only. */
  | { status: "loaded"; data: T; loadedAt: number };

/**
 * One of the app's read-only API routes: loaded on opening and whenever the viewer returns to the
 * screen. A failed load replaces the figures, so old ones are never shown as if they were current.
 * `accepts` checks enough of the body to render it safely: an error page or an older API must not
 * be shown as figures. The Worker has already validated the rest against its contract.
 */
export function useApi<T>(
  url: string,
  accepts: (body: unknown) => body is T,
): { state: ApiState<T>; retry: () => void } {
  const [state, setState] = useState<ApiState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    // Aborted when a newer load starts, so an old answer can't replace a newer one.
    const controller = new AbortController();
    const load = async (): Promise<ApiState<T>> => {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(TIMEOUT_MS)]);
        const res = await fetch(url, { signal });
        const body: unknown = res.ok ? await res.json() : null;
        return accepts(body)
          ? { status: "loaded", data: body, loadedAt: Date.now() }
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
  }, [url, accepts, attempt]);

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

/** Whether a body is an object holding every one of these fields. */
export const hasFields = (body: unknown, fields: readonly string[]): boolean =>
  typeof body === "object" && body !== null && fields.every((field) => field in body);
