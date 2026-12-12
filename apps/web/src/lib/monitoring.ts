import { init } from "@sentry/browser";

// Events go to the Worker's tunnel, which scrubs them and sets the real DSN: this placeholder
// only gives the SDK a well-formed one, and Sentry never sees the user's IP.
const PLACEHOLDER_DSN = "https://public@sentry.invalid/1";
export const TUNNEL = "/api/monitoring/tunnel";

/**
 * Starts Sentry only if the Worker says SENTRY_DSN is set (production). Previews, local runs and
 * any error reading the config leave it off. Returns whether it started.
 */
export async function initMonitoring(
  get: (url: string) => Promise<Response> = fetch,
): Promise<boolean> {
  try {
    const res = await get("/api/monitoring/config");
    const body: unknown = res.ok ? await res.json() : null;
    if (
      typeof body !== "object" ||
      body === null ||
      !("enabled" in body) ||
      body.enabled !== true
    ) {
      return false;
    }
  } catch {
    return false;
  }
  init({
    dsn: PLACEHOLDER_DSN,
    tunnel: TUNNEL,
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, urlQueryParams: false },
    beforeBreadcrumb: () => null,
  });
  return true;
}
