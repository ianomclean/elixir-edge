import { describe, expect, it } from "vitest";
import { scrubEvent, sentryOptions } from "../../src/monitoring/sentry";

describe("sentryOptions", () => {
  it("is off without SENTRY_DSN; with it, collects no personal data or breadcrumbs", () => {
    expect(sentryOptions({})).toMatchObject({ enabled: false, dsn: undefined });
    const options = sentryOptions({ SENTRY_DSN: "https://key@o1.ingest.sentry.io/42" });
    expect(options.enabled).toBe(true);
    expect(options.dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
    });
    expect(options.beforeBreadcrumb()).toBeNull();
  });
});

describe("scrubEvent", () => {
  it("drops the user, IP, request, breadcrumbs and extra data, and redacts tags", () => {
    const out = scrubEvent({
      type: undefined,
      user: { id: "1", ip_address: "203.0.113.9" },
      request: { url: "https://x/api/players/%23PQL00000", headers: { cookie: "c" } },
      breadcrumbs: [{ message: "#PQL00000" }],
      extra: { name: "Synthetic Player" },
      server_name: "host",
      message: "sync failed for #PQL00000 (#3 retry)",
      transaction: "GET /players/%23PQL00002",
      exception: { values: [{ type: "Error", value: "no clan #pql00002" }] },
      contexts: { state: { note: "#PQL00000" } },
    });
    expect(out).toEqual({
      message: "sync failed for #[tag] (#3 retry)",
      transaction: "GET /players/#[tag]",
      exception: { values: [{ type: "Error", value: "no clan #[tag]" }] },
      contexts: { state: { note: "#[tag]" } },
    });
  });
});
