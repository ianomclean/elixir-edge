import type { Breadcrumb } from "@sentry/cloudflare";
import type { Env } from "../env";

// Player and clan tags (#, or %23 in URLs, then the game's tag alphabet) are personal data (ADR-0003).
const TAG = /(?:#|%23)[0289PYLQGRJCUV]{3,14}\b/gi;
// A "name" value inside JSON embedded in a string (a response body in an error message): player
// and clan names. In the serialised event its quotes are escaped (\"name\": \"...\"), so the
// event's own fields, such as sdk.name, are untouched. Matches a value cut short, too.
const EMBEDDED_NAME = /(\\"name\\":\s*\\")(?:[^"\\]|\\[^"])*/g;
const DROPPED = new Set(["user", "request", "breadcrumbs", "extra", "server_name"]);

/**
 * Drops the user (and any IP address), the request (URL, headers, cookies), breadcrumbs and extra
 * data, and redacts tags, and names in any embedded JSON, in every remaining string. The tunnel
 * also runs it on browser events.
 */
export function scrubEvent<E extends object>(event: E): E {
  const kept = Object.fromEntries(Object.entries(event).filter(([key]) => !DROPPED.has(key)));
  const text = JSON.stringify(kept).replace(TAG, "#[tag]").replace(EMBEDDED_NAME, "$1[redacted]");
  return JSON.parse(text) as E;
}

// The defaults collect all of this. (GraphQL, AI and MCP settings apply only to unused integrations.)
export const NO_PERSONAL_DATA = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
};

/** On only when the SENTRY_DSN secret is set (production): previews and local runs send nothing. */
export function sentryOptions(env: Pick<Env, "SENTRY_DSN">) {
  return {
    dsn: env.SENTRY_DSN,
    enabled: Boolean(env.SENTRY_DSN),
    dataCollection: NO_PERSONAL_DATA,
    beforeSend: scrubEvent,
    beforeBreadcrumb: (): Breadcrumb | null => null,
  };
}
