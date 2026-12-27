import { describe, expect, it } from "vitest";

// Only src/ingest/client.ts calls the game API (constitution III, CLAUDE.md "Game API rules"):
// no other module builds an API path or names the proxy, so every F2 job goes through it.
const sources = import.meta.glob("../../src/**/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
});
const relative = (path: string) => path.replace("../../src/", "");
const API_PATH = /["'`]\/(?:players|clans|cards|locations)\/|royaleapi|api\.clashroyale/;
// schemas.ts names endpoints in doc comments only.
const ALLOWED = ["ingest/client.ts", "ingest/schemas.ts"];

describe("game API access", () => {
  it("is built only in ingest/client.ts", () => {
    const offenders = Object.entries(sources)
      .filter(([path, text]) => !ALLOWED.includes(relative(path)) && API_PATH.test(text))
      .map(([path]) => relative(path));
    expect(offenders).toEqual([]);
  });

  it("schemas.ts holds no API path in code", () => {
    const text = sources["../../src/ingest/schemas.ts"] ?? "";
    const code = text.replace(/\/\*\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(code).not.toMatch(API_PATH);
  });

  it("covers every F2, F3 and F4 job module", () => {
    const names = Object.keys(sources).map(relative);
    for (const job of [
      "clan-sync",
      "river-race-sync",
      "race-log-sync",
      "member-battle-sync",
      "card-list-sync",
      "clan-ranking-sync",
      "top-deck-sample",
    ]) {
      expect(names).toContain(`ingest/${job}.ts`);
    }
  });
});
