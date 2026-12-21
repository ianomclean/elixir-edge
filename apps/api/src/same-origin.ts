// The shared cross-site check for state-changing routes (threat model U4). Access lets a signed-in
// user's browser through whatever page started the request, so without this a page on another
// site could POST with the user's Access cookie. Mount it once, ahead of every state-changing
// route: `src/index.ts` puts it on all of `/api/*`, so new routes inherit it.
import type { MiddlewareHandler } from "hono";

/** Methods that change nothing, so cross-site links, images and reads still work. */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Fetch Metadata values a state-changing request may carry. "same-site" is refused too: every
 * `*.workers.dev` Worker on the account is the same site, so a preview's page would pass.
 * "none" is a request the user started themselves, such as a typed URL.
 */
const ALLOWED_FETCH_SITES = new Set(["same-origin", "none"]);

type Reason = "sec_fetch_site" | "origin";

/** Why a request must be refused, or null if nothing shows it came from another site. */
export function crossSiteReason(request: Request): Reason | null {
  if (SAFE_METHODS.has(request.method)) return null;
  const site = request.headers.get("Sec-Fetch-Site");
  if (site !== null && !ALLOWED_FETCH_SITES.has(site)) return "sec_fetch_site";
  const origin = request.headers.get("Origin");
  // "null" (an opaque origin, e.g. a sandboxed frame) never equals a real origin.
  if (origin !== null && origin !== new URL(request.url).origin) return "origin";
  // Neither header: not a browser request (a service token, curl). Browsers send Origin on every
  // cross-origin POST, so a cross-site one is never missing both.
  return null;
}

/**
 * Refuses a state-changing request whose `Origin` or `Sec-Fetch-Site` shows it came from another
 * site, with the same 403 body as Access. Logs the reason and path only, never a header value.
 */
export const rejectCrossSite: MiddlewareHandler = async (c, next) => {
  const reason = crossSiteReason(c.req.raw);
  if (reason === null) {
    await next();
    return;
  }
  console.warn(JSON.stringify({ event: "cross_site.rejected", reason, path: c.req.path }));
  return c.json({ error: "forbidden" }, 403);
};
