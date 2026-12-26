import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TodaySchema } from "../../src/today/contract";
import { loadToday } from "../../src/today/load";
import { CERTS_URL, HEADER, mintToken, mockAccessCerts } from "../support/access";
import { captureLogs, syncEnv } from "../support/sync";

const PANELS = [
  "war",
  "race",
  "trophies",
  "record",
  "lastBattles",
  "nemesis",
  "ukRank",
  "headline",
];
const URL_TODAY = "https://example.com/api/today";

let fetchSpy: ReturnType<typeof mockAccessCerts>;
beforeEach(() => {
  fetchSpy = mockAccessCerts();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const withToken = async (init: RequestInit = {}) =>
  exports.default.fetch(URL_TODAY, { ...init, headers: { [HEADER]: await mintToken() } });

describe("GET /api/today", () => {
  it("refuses a request without a valid token, like every other (FR-023)", async () => {
    const res = await exports.default.fetch(URL_TODAY);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
  });

  it("answers with every panel, matching the contract, and is never cached", async () => {
    const before = Date.now();
    const res = await withToken();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = TodaySchema.parse(await res.json());
    expect(Object.keys(body)).toEqual(["generatedAt", ...PANELS]);
    expect(Date.parse(body.generatedAt)).toBeGreaterThanOrEqual(before);
  });

  it("shows no figure in any panel on the first day of use", async () => {
    const body = TodaySchema.parse(await (await withToken()).json());
    for (const { status } of Object.values(body).filter((p) => typeof p !== "string")) {
      expect(status).toBe("no_data");
    }
  });

  it("calls neither the game API nor the news site (FR-013)", async () => {
    await withToken();
    const urls = fetchSpy.mock.calls.map(([input]) =>
      input instanceof Request ? input.url : input.toString(),
    );
    expect(urls.filter((url) => url !== CERTS_URL)).toEqual([]);
  });

  it("is read-only", async () => {
    expect((await withToken({ method: "DELETE" })).status).toBe(404);
  });
});

describe("loadToday (FR-011)", () => {
  const now = new Date("2026-12-10T12:00:00.000Z");

  it("marks only the failing panel, and logs its name without the cause", async () => {
    const logs = captureLogs();
    const today = await loadToday(syncEnv(), now, {
      race: () => Promise.reject(new Error("secret cause #PQL00000")),
    });
    expect(today.race).toEqual({ status: "error" });
    for (const name of PANELS.filter((p) => p !== "race")) {
      expect(today[name as "war"].status, name).toBe("no_data");
    }
    expect(logs.events()).toEqual([{ event: "today.panel_failed", panel: "race" }]);
    expect(logs.text()).not.toMatch(/secret|PQL/);
  });

  it("refuses to send a panel that breaks the contract, such as an extra field", async () => {
    captureLogs();
    const extra = { status: "no_race", fetchedAt: now.toISOString(), stale: false, tag: "#PQL0" };
    const today = await loadToday(syncEnv(), now, {
      race: () => Promise.resolve(extra as { status: "no_race"; fetchedAt: string; stale: false }),
    });
    expect(today.race).toEqual({ status: "error" });
    expect(today.war.status).toBe("no_data");
  });

  it("still answers when the database is unavailable", async () => {
    captureLogs();
    const db = {
      prepare: () => {
        throw new Error("down");
      },
    } as unknown as typeof env.DB;
    const today = await loadToday({ ...syncEnv(), DB: db }, now);
    expect(TodaySchema.safeParse(today).success).toBe(true);
  });
});
