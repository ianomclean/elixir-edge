import { describe, expect, it } from "vitest";
import { scrubEvent } from "../../src/monitoring/sentry";
import seed from "../../seed/preview.sql?raw";
import battlelog from "../fixtures/battlelog.json?raw";
import player from "../fixtures/player.json?raw";

// Only the replay job (and the owner's export script, outside src/) may read raw or quarantined
// responses: never a screen, an API route, error tracking, a fixture or the preview seed
// (FR-009, FR-018, constitution IV; US4 scenarios 4 and 6).

const sources = import.meta.glob("../../src/**/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
});
const fixtures = import.meta.glob("../fixtures/*", {
  query: "?raw",
  import: "default",
  eager: true,
});

const RAW_NAMES = /raw_response|quarantined_response|rawResponse|quarantinedResponse/;
const ALLOWED = ["ingest/raw-store.ts", "ingest/replay.ts", "db/schema.ts"];
const RAW_MODULES = /from\s+["'][./]*(?:ingest\/)?(?:raw-store|replay)["']/;
const RAW_TABLE_IMPORT = /import\s*\{[^}]*\b(?:rawResponse|quarantinedResponse)\b[^}]*\}\s*from/;
const INSERT_INTO_RAW =
  /INSERT\s+(?:OR\s+\w+\s+)?INTO\s+[`"]?(?:raw_response|quarantined_response)/i;

const relative = (path: string) => path.replace("../../src/", "");

/** Problems in one source file: mentions of the raw tables outside the allowed modules. */
function mentions(path: string, text: string): string[] {
  return ALLOWED.includes(relative(path)) || !RAW_NAMES.test(text) ? [] : [relative(path)];
}

/** Problems in one source file: a Hono route module importing raw access. */
function routeImports(path: string, text: string): string[] {
  const isRouteModule = /from\s+["']hono(?:\/[^"']*)?["']/.test(text);
  return isRouteModule && (RAW_MODULES.test(text) || RAW_TABLE_IMPORT.test(text))
    ? [relative(path)]
    : [];
}

describe("raw and quarantined responses: who may touch them", () => {
  it("found the source files", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(10);
    expect(Object.keys(sources).map(relative)).toEqual(expect.arrayContaining(ALLOWED));
  });

  it("are named only in raw-store.ts, replay.ts and the schema", () => {
    const problems = Object.entries(sources).flatMap(([path, text]) => mentions(path, text));
    expect(problems).toEqual([]);
  });

  it("are never imported by a Hono route module", () => {
    const problems = Object.entries(sources).flatMap(([path, text]) => routeImports(path, text));
    expect(problems).toEqual([]);
  });

  it("are never inserted by the preview seed or a test fixture", () => {
    expect(seed).not.toMatch(RAW_NAMES);
    for (const [path, text] of Object.entries(fixtures)) {
      expect(INSERT_INTO_RAW.test(text), path).toBe(false);
    }
  });
});

describe("the guards themselves", () => {
  it("flag a mention outside the allowed modules", () => {
    expect(
      mentions("../../src/clan/routes.ts", 'db.prepare("SELECT body FROM raw_response")'),
    ).toEqual(["clan/routes.ts"]);
    expect(mentions("../../src/ingest/replay.ts", "FROM quarantined_response")).toEqual([]);
  });

  it("flag a route module importing raw access", () => {
    const route = 'import { Hono } from "hono";\nimport { gunzip } from "../ingest/raw-store";';
    const table =
      'import { Hono } from "hono";\nimport { battle, rawResponse } from "./db/schema";';
    expect(routeImports("../../src/x.ts", route)).toEqual(["x.ts"]);
    expect(routeImports("../../src/y.ts", table)).toEqual(["y.ts"]);
    expect(routeImports("../../src/z.ts", 'import { gunzip } from "./raw-store";')).toEqual([]);
  });

  it("flag an insert into a raw table", () => {
    expect(INSERT_INTO_RAW.test("INSERT OR IGNORE INTO `quarantined_response` VALUES (1)")).toBe(
      true,
    );
    expect(INSERT_INTO_RAW.test("INSERT INTO battle VALUES (1)")).toBe(false);
  });
});

describe("error tracking never carries a response body", () => {
  const names = [
    ...`${battlelog}${player}`.matchAll(/"name":\s*"(Test (?:Player|Clan) \d+)"/g),
  ].map((m) => m[1] ?? "");

  it.each([
    ["a battle log", battlelog],
    ["a profile", player],
  ])("scrubEvent removes names and tags from an error carrying %s", (_what, body) => {
    const event = {
      message: `Unexpected response: ${body.slice(0, 2000)}`,
      exception: { values: [{ type: "Error", value: body.slice(0, 4000) }] },
      contexts: { response: { body: body.slice(0, 1000) } },
    };
    const out = JSON.stringify(scrubEvent(event));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(out).not.toContain(name);
    expect(out).not.toMatch(/#PQL|%23PQL/);
    expect(out).toContain("[redacted]");
  });

  it("keeps the rest of the event readable", () => {
    const out = scrubEvent({
      sdk: { name: "sentry.javascript.cloudflare" },
      exception: { values: [{ type: "SyncError", value: "Battle sync failed: validation" }] },
    });
    expect(out).toEqual({
      sdk: { name: "sentry.javascript.cloudflare" },
      exception: { values: [{ type: "SyncError", value: "Battle sync failed: validation" }] },
    });
  });
});
