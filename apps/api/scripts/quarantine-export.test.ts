import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { main, type ExportDeps } from "./quarantine-export.ts";

// Runs in Node (vitest "scripts" project). The command runner is a test double: nothing here
// runs wrangler or touches a real database.
const REPO = join(import.meta.dirname, "..", "..", "..");
const BODY = '[{"battleTime":"x","team":[{"tag":"#PQL00000","name":"Test Player 001"}]}]';
const ISSUES = [{ path: [0, "battleTime"], code: "invalid_type" }];

let outDir: string;
beforeEach(async () => {
  outDir = await mkdtemp(join(tmpdir(), "quarantine-export-"));
});
afterEach(async () => {
  await rm(outDir, { recursive: true, force: true });
});

/** Wrangler's --json output: one result set per statement. */
const wranglerJson = (rows: unknown[]) => JSON.stringify([{ results: rows, success: true }]);

function harness(rows: unknown[]) {
  const commands: { command: string; args: string[] }[] = [];
  const out: string[] = [];
  const err: string[] = [];
  const deps: ExportDeps = {
    run: (command, args) => {
      commands.push({ command, args });
      return Promise.resolve(wranglerJson(rows));
    },
    repoRoot: REPO,
    cwd: outDir,
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  };
  return { deps, commands, out, err };
}

const row = {
  id: 7,
  endpoint: "battlelog",
  tag: "#PQL00000",
  fetched_at: "2026-12-10T12:00:00.000Z",
  issues: JSON.stringify(ISSUES),
  body_hex: gzipSync(BODY).toString("hex"),
};

describe("quarantine-export export", () => {
  it("writes exactly one response, unparsed, with its metadata (US4 AS 5)", async () => {
    const { deps, commands, out } = harness([row]);
    const target = join(outDir, "q7.json");
    expect(await main(["export", "7", "--out", target], deps)).toBe(0);

    const written = JSON.parse(await readFile(target, "utf8")) as Record<string, unknown>;
    expect(written).toEqual({
      endpoint: "battlelog",
      tag: "#PQL00000",
      fetchedAt: "2026-12-10T12:00:00.000Z",
      issues: ISSUES,
      body: BODY,
    });
    expect(typeof written.body).toBe("string");
    expect((await stat(target)).mode & 0o077).toBe(0);

    expect(commands).toHaveLength(1);
    const [call] = commands;
    expect(call?.command).toBe("pnpm");
    expect(call?.args.slice(0, 7)).toEqual([
      "exec",
      "wrangler",
      "d1",
      "execute",
      "elixir-edge",
      "--remote",
      "--json",
    ]);
    expect(call?.args.join(" ")).toMatch(/FROM quarantined_response WHERE id = 7$/);
    expect(out.join("\n")).toMatch(/replace every player name and tag/i);
    expect(out.join("\n")).not.toContain("Test Player 001");
  });

  it("resolves a relative --out against the directory the owner ran it from", async () => {
    const { deps } = harness([row]);
    expect(await main(["export", "7", "--out", "q.json"], deps)).toBe(0);
    await expect(stat(join(outDir, "q.json"))).resolves.toBeTruthy();
  });

  it.each([
    ["no --out", ["export", "7"]],
    ["--out with no path", ["export", "7", "--out"]],
    [
      "--out inside the repository",
      ["export", "7", "--out", join(REPO, "apps/api/test/fixtures/q.json")],
    ],
    ["--out at the repository root", ["export", "7", "--out", REPO]],
    [
      "a relative --out that climbs into the repository",
      ["export", "7", "--out", join("..", "..", REPO, "q.json")],
    ],
  ])("refuses with exit 2: %s", async (_case, argv) => {
    const { deps, commands, err } = harness([row]);
    expect(await main(argv, deps)).toBe(2);
    expect(commands).toEqual([]);
    expect(err.join("\n")).toMatch(/--out/);
  });

  it.each([["abc"], ["7; DROP TABLE battle"], ["-1"], ["1.5"]])("refuses the id %j", async (id) => {
    const { deps, commands } = harness([row]);
    expect(await main(["export", id, "--out", join(outDir, "x.json")], deps)).toBe(2);
    expect(commands).toEqual([]);
  });

  it("exits 1 and writes nothing when the id doesn't exist", async () => {
    const { deps } = harness([]);
    const target = join(outDir, "none.json");
    expect(await main(["export", "8", "--out", target], deps)).toBe(1);
    await expect(stat(target)).rejects.toThrow();
  });
});

describe("quarantine-export list", () => {
  it("shows metadata only, never a tag or body", async () => {
    const { deps, commands, out } = harness([
      {
        id: 7,
        endpoint: "battlelog",
        fetched_at: "2026-12-10T12:00:00.000Z",
        size_bytes: 1234,
        issue_count: 1,
        status: "pending",
        // Even if the database returned these, they are not printed.
        tag: "#PQL00000",
        body_hex: row.body_hex,
      },
    ]);
    expect(await main(["list"], deps)).toBe(0);
    const sql = commands[0]?.args.at(-1) ?? "";
    expect(sql).toMatch(
      /^SELECT id, endpoint, fetched_at, size_bytes, .*status FROM quarantined_response/,
    );
    expect(sql).not.toMatch(/\btag\b|\bbody\b/);
    const text = out.join("\n");
    expect(text).toContain("7");
    expect(text).toContain("battlelog");
    expect(text).toContain("pending");
    expect(text).not.toContain("#PQL");
    expect(text).not.toContain(row.body_hex.slice(0, 16));
  });

  it("prints usage and exits 2 for an unknown command", async () => {
    const { deps, err } = harness([]);
    expect(await main(["dump"], deps)).toBe(2);
    expect(err.join("\n")).toMatch(/usage/i);
  });
});
