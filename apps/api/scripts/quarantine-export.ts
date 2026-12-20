// Owner-only export of one quarantined response (contracts/quarantine-export.md, FR-018, US4 AS 5).
// Run by the project owner, on their own machine, with their own Wrangler login. Agents and CI
// never run it. The exported body still holds real names and tags, so it is written only outside
// the repository, readable by the owner only.
//
//   pnpm --filter @elixir-edge/api quarantine:list
//   pnpm --filter @elixir-edge/api quarantine:export <id> --out <path outside the repository>
import { execFile } from "node:child_process";
import { realpath, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface ExportDeps {
  /** Runs a command without a shell and resolves with its stdout. */
  run: (command: string, args: string[]) => Promise<string>;
  repoRoot: string;
  /** Where the owner ran the command: relative --out paths resolve against it. */
  cwd: string;
  out: (line: string) => void;
  err: (line: string) => void;
}

const USAGE = [
  "usage: quarantine-export.ts list",
  "       quarantine-export.ts export <id> --out <path outside the repository>",
].join("\n");

const REMINDER =
  "Reminder: replace every player name and tag (Test Player NNN, Test Clan NN, #PQL…) before " +
  "this body becomes a test fixture, then delete this file. Never commit it or give it to an agent.";

const LIST_SQL =
  "SELECT id, endpoint, fetched_at, size_bytes, json_array_length(issues) AS issue_count, status " +
  "FROM quarantined_response ORDER BY id";

const exportSql = (id: number) =>
  "SELECT id, endpoint, tag, fetched_at, issues, hex(body) AS body_hex " +
  `FROM quarantined_response WHERE id = ${String(id)}`;

/** `wrangler d1 execute --json` for one statement; returns its rows. */
async function query(deps: ExportDeps, sql: string): Promise<Record<string, unknown>[]> {
  const stdout = await deps.run("pnpm", [
    "exec",
    "wrangler",
    "d1",
    "execute",
    "elixir-edge",
    "--remote",
    "--json",
    "--command",
    sql,
  ]);
  const parsed = JSON.parse(stdout) as { results?: Record<string, unknown>[] }[];
  return parsed[0]?.results ?? [];
}

/** Whether `path` is the repository or anything inside it. */
function inside(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/** Resolves --out, following a symlinked parent directory where it exists. */
async function resolveOut(deps: ExportDeps, out: string): Promise<string> {
  const target = resolve(deps.cwd, out);
  try {
    return resolve(await realpath(dirname(target)), relative(dirname(target), target));
  } catch {
    return target;
  }
}

async function gunzipHex(hex: string): Promise<string> {
  const bytes = Uint8Array.from(hex.match(/../g) ?? [], (byte) => parseInt(byte, 16));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

async function list(deps: ExportDeps): Promise<number> {
  const rows = await query(deps, LIST_SQL);
  deps.out("id\tendpoint\tfetched_at\tsize_bytes\tissues\tstatus");
  for (const r of rows) {
    const fields = [r.id, r.endpoint, r.fetched_at, r.size_bytes, r.issue_count, r.status];
    deps.out(fields.map((f) => String(f)).join("\t"));
  }
  return 0;
}

async function exportOne(deps: ExportDeps, args: string[]): Promise<number> {
  const [idText, flag, outArg] = args;
  if (!idText || !/^\d+$/.test(idText)) {
    deps.err(`The id must be a whole number.\n${USAGE}`);
    return 2;
  }
  if (flag !== "--out" || !outArg) {
    deps.err(`--out <path outside the repository> is required.\n${USAGE}`);
    return 2;
  }
  const target = await resolveOut(deps, outArg);
  const root = await realpath(deps.repoRoot).catch(() => resolve(deps.repoRoot));
  if (inside(root, target)) {
    deps.err("--out must be outside the repository, so the unredacted body can't be committed.");
    return 2;
  }

  const [row] = await query(deps, exportSql(Number(idText)));
  if (!row) {
    deps.err(`No quarantined response with id ${idText}.`);
    return 1;
  }
  const exported = {
    endpoint: row.endpoint,
    tag: row.tag,
    fetchedAt: row.fetched_at,
    issues: JSON.parse(String(row.issues)) as unknown,
    body: await gunzipHex(String(row.body_hex)),
  };
  await writeFile(target, `${JSON.stringify(exported, null, 2)}\n`, { mode: 0o600, flag: "wx" });
  deps.out(`Wrote quarantined response ${idText} to ${target}`);
  deps.out(REMINDER);
  return 0;
}

/** Returns the exit code. */
export async function main(argv: string[], deps: ExportDeps): Promise<number> {
  const [command, ...rest] = argv;
  if (command === "list") return list(deps);
  if (command === "export") return exportOne(deps, rest);
  deps.err(USAGE);
  return 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const deps: ExportDeps = {
    run: (command, args) =>
      new Promise((done, fail) => {
        execFile(
          command,
          args,
          { cwd: deps.repoRoot, maxBuffer: 64 * 1024 * 1024 },
          (error, stdout) => {
            if (error) fail(new Error(`${command} ${args.slice(0, 5).join(" ")} failed`));
            else done(stdout);
          },
        );
      }),
    repoRoot: fileURLToPath(new URL("../../../", import.meta.url)),
    // pnpm runs package scripts in apps/api; INIT_CWD is where the owner typed the command.
    cwd: process.env.INIT_CWD ?? process.cwd(),
    out: (line) => {
      console.log(line);
    },
    err: (line) => {
      console.error(line);
    },
  };
  process.exitCode = await main(process.argv.slice(2), deps);
}
