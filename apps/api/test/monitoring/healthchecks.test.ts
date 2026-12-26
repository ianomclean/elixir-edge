import { afterEach, describe, expect, it, vi } from "vitest";
import { withHealthcheck } from "../../src/monitoring/healthchecks";

type Send = (url: string, init: RequestInit) => Promise<Response>;
const URL = "https://hc-ping.com/00000000-0000-0000-0000-000000000000";
const respond = (status: number) =>
  vi.fn<Send>(() => Promise.resolve(new Response(null, { status })));
const offline = () => vi.fn<Send>(() => Promise.reject(new Error("offline")));
const boom = new Error("sync failed");

afterEach(() => {
  vi.restoreAllMocks();
});

describe("withHealthcheck", () => {
  it("pings the URL after a successful sync, and URL/fail after a failed one", async () => {
    const send = respond(200);
    await expect(withHealthcheck(URL, () => Promise.resolve(7), send)).resolves.toBe(7);
    await expect(withHealthcheck(`${URL}/`, () => Promise.reject(boom), send)).rejects.toBe(boom);
    expect(send.mock.calls.map((call) => call[0])).toEqual([URL, `${URL}/fail`]);
  });

  it("never breaks the sync when a ping fails, and never logs the URL", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await expect(withHealthcheck(URL, () => Promise.resolve("ok"), offline())).resolves.toBe("ok");
    await expect(withHealthcheck(URL, () => Promise.resolve("ok"), respond(500))).resolves.toBe(
      "ok",
    );
    await expect(withHealthcheck(URL, () => Promise.reject(boom), offline())).rejects.toBe(boom);
    expect(warn).toHaveBeenCalledTimes(3);
    expect(warn.mock.calls.flat().join(" ")).not.toContain("hc-ping.com");
  });

  it("sends nothing without a check URL (previews, local runs)", async () => {
    const send = respond(200);
    await expect(withHealthcheck(undefined, () => Promise.resolve(1), send)).resolves.toBe(1);
    await expect(withHealthcheck(undefined, () => Promise.reject(boom), send)).rejects.toBe(boom);
    expect(send).not.toHaveBeenCalled();
  });

  it("sends no failure signal for a job that only reports success (F3 FR-019)", async () => {
    const send = respond(200);
    await expect(withHealthcheck(URL, () => Promise.reject(boom), send, "success")).rejects.toBe(
      boom,
    );
    expect(send).not.toHaveBeenCalled();
    await withHealthcheck(URL, () => Promise.resolve(1), send, "success");
    expect(send.mock.calls.map((call) => call[0])).toEqual([URL]);
  });
});
