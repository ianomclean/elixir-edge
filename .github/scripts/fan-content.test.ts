import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { checkFanContent, NOTICE, parseJsonc, readBannedWords } from "./fan-content.ts";

const POLICY = `fan_content:
  disclaimer_required: true
  banned_in_name_manifest_domain: ["clash", "royale", "supercell"]
`;

/** A minimal repo that passes every check; `changes` overrides or removes (null) files. */
function repo(changes: Record<string, string | null> = {}): string {
  const root = mkdtempSync(join(tmpdir(), "fan-content-"));
  const files: Record<string, string | null> = {
    "factory/policy.yml": POLICY,
    "package.json": JSON.stringify({ name: "elixir-edge" }),
    "apps/web/package.json": JSON.stringify({ name: "@elixir-edge/web" }),
    "apps/web/index.html": "<html><head><title>Elixir Edge</title></head></html>",
    "apps/web/src/components/Footer.tsx": `export const N = ${JSON.stringify(NOTICE)};`,
    "apps/web/dist/index.html": "<html><head><title>Elixir Edge</title></head></html>",
    "apps/web/dist/manifest.webmanifest": JSON.stringify({
      name: "Elixir Edge",
      short_name: "Elixir Edge",
    }),
    "apps/web/dist/assets/index-abc.js": `const n=${JSON.stringify(NOTICE)};`,
    "wrangler.jsonc": `{
      // A comment mentioning Supercell is fine: only name and routes are checked.
      "name": "elixir-edge",
      "vars": { "CR_API_BASE_URL": "https://proxy.royaleapi.dev/v1", },
    }`,
    ...changes,
  };
  for (const [path, content] of Object.entries(files)) {
    if (content === null) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

describe("readBannedWords", () => {
  it("reads the banned words from factory/policy.yml", () => {
    assert.deepEqual(readBannedWords(POLICY), ["clash", "royale", "supercell"]);
  });

  it("throws if the list is missing, so the gate cannot pass by accident", () => {
    assert.throws(() => readBannedWords("fan_content:\n  disclaimer_required: true\n"));
  });
});

describe("parseJsonc", () => {
  it("strips comments and trailing commas but keeps // inside strings", () => {
    const value = parseJsonc(`{ /* a */ "u": "https://x.dev", // b
      "l": [1, 2,], }`);
    assert.deepEqual(value, { u: "https://x.dev", l: [1, 2] });
  });
});

describe("checkFanContent", () => {
  it("passes a compliant repo", () => {
    assert.deepEqual(checkFanContent(repo()), []);
  });

  it("fails when the notice is missing from the web source", () => {
    const problems = checkFanContent(
      repo({ "apps/web/src/components/Footer.tsx": "export const N = 'Not affiliated.';" }),
    );
    assert.match(problems.join("\n"), /notice.*source/i);
  });

  it("ignores the notice in test files", () => {
    const problems = checkFanContent(
      repo({
        "apps/web/src/components/Footer.tsx": "export const N = '';",
        "apps/web/src/components/Footer.test.tsx": `const n = ${JSON.stringify(NOTICE)};`,
      }),
    );
    assert.match(problems.join("\n"), /notice.*source/i);
  });

  it("fails when the notice is missing from the built app", () => {
    const problems = checkFanContent(repo({ "apps/web/dist/assets/index-abc.js": "const n='';" }));
    assert.match(problems.join("\n"), /notice.*build/i);
  });

  it("fails when the web build is missing", () => {
    const problems = checkFanContent(
      repo({
        "apps/web/dist/manifest.webmanifest": null,
        "apps/web/dist/index.html": null,
        "apps/web/dist/assets/index-abc.js": null,
      }),
    );
    assert.match(problems.join("\n"), /pnpm build/);
  });

  const banned: [string, Record<string, string>][] = [
    ["manifest name", { "apps/web/dist/manifest.webmanifest": '{"name":"Clash Helper"}' }],
    ["manifest short_name", { "apps/web/dist/manifest.webmanifest": '{"short_name":"ROYALE"}' }],
    ["page title", { "apps/web/index.html": "<title>Supercell stats</title>" }],
    ["built page title", { "apps/web/dist/index.html": "<title>Clash</title>" }],
    ["package name", { "apps/web/package.json": '{"name":"clash-web"}' }],
    ["worker name", { "wrangler.jsonc": '{ "name": "royale-edge" }' }],
    ["route", { "wrangler.jsonc": '{ "name": "e", "routes": [{ "pattern": "supercell.example" }] }' }],
  ];
  for (const [where, changes] of banned) {
    it(`fails when a banned word is in the ${where}`, () => {
      const problems = checkFanContent(repo(changes));
      assert.ok(problems.length > 0, `expected a problem for ${where}`);
      assert.match(problems.join("\n"), /banned word/i);
    });
  }
});
