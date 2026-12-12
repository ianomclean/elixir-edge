import { init } from "@sentry/browser";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initMonitoring, TUNNEL } from "./monitoring";

vi.mock("@sentry/browser", () => ({ init: vi.fn() }));

const json =
  (body: unknown, status = 200) =>
  () =>
    Promise.resolve(Response.json(body, { status }));

afterEach(() => {
  vi.clearAllMocks();
});

describe("initMonitoring", () => {
  it("stays off without SENTRY_DSN (previews, local runs) or when the config can't be read", async () => {
    for (const get of [
      json({ enabled: false }),
      json({ enabled: true }, 403),
      json("yes"),
      () => Promise.reject(new Error("offline")),
    ]) {
      await expect(initMonitoring(get)).resolves.toBe(false);
    }
    expect(init).not.toHaveBeenCalled();
  });

  it("starts through the Worker's tunnel, collecting no personal data", async () => {
    await expect(initMonitoring(json({ enabled: true }))).resolves.toBe(true);
    expect(vi.mocked(init).mock.calls[0]?.[0]).toMatchObject({
      tunnel: TUNNEL,
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        urlQueryParams: false,
      },
    });
  });
});
