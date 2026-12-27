// Agent evals (.github/workflows/evals.yml, factory/evals/README.md): reads the golden tasks, runs
// one task's hidden acceptance test and adds up the score.
//
// Usage (CI):
//   node evals.ts list <tasks-dir>                       (writes tasks=<JSON> to $GITHUB_OUTPUT)
//   node evals.ts grade <task-dir> <workspace> <result.json> <changes-dir>
//   node evals.ts score <tasks-dir> <results-dir>        (last line: "Eval score: N/10")
//
// `grade` runs code the agent wrote, so it belongs in a job with no secrets.
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, matchesGlob } from "node:path";

/** The size of the eval set: the score is always out of this. */
export const TASK_COUNT = 10;

/**
 * Files that decide how the hidden tests run. evals.yml leaves the agent's changes to them out of
 * changes.patch (evals.test.ts keeps its list the same as this one), and touching one fails the task.
 */
export const PROTECTED = [
  "**/package.json",
  "**/pnpm-lock.yaml",
  // Vite's config files hold Vitest's config too.
  "**/vite*.config.*",
  "**/vitest.workspace.*",
  "**/tsconfig*.json",
  // Vitest's setupFiles.
  "apps/api/test/apply-migrations.ts",
];

export interface Task {
  id: string;
  title: string;
  /** The backlog feature it is about, e.g. "F1". */
  feature: string;
  /** The starting commit, before setup.patch. */
  commit: string;
  /** Hidden acceptance tests: file in the task's folder → where it is copied in the repository. */
  tests: Record<string, string>;
  /** Existing tests that must pass too, as the agent leaves them. */
  suites: string[];
}

export interface Result {
  id: string;
  passed: boolean;
  /** How the agent's step ended: "success", "failure", … */
  agent: string;
  /** Why it failed, when that isn't a failing test. */
  reason?: string;
}

const TEST_PATH = /^(apps\/(?:api|web))\/((?:[\w-]+\/)+[\w.-]+\.test\.tsx?)$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
const isTestPath = (v: unknown): v is string => typeof v === "string" && TEST_PATH.test(v);

/** Validates a task.json. */
export function parseTask(id: string, value: unknown): Task {
  const fail = (what: string) => new Error(`${id}/task.json: ${what}`);
  if (!/^\d{2}-[a-z0-9-]+$/.test(id)) throw new Error(`Unexpected task folder name: ${id}`);
  if (!isRecord(value)) throw fail("is not an object");
  const { title, feature, commit, tests, suites } = value;
  if (typeof title !== "string" || title === "") throw fail("needs a title");
  if (typeof feature !== "string" || !/^F\d$/.test(feature)) throw fail("needs a feature");
  if (typeof commit !== "string" || !/^[0-9a-f]{40}$/.test(commit)) {
    throw fail("needs a full commit SHA");
  }
  if (!isRecord(tests) || Object.keys(tests).length === 0) throw fail("needs a hidden test");
  const hidden: Record<string, string> = {};
  for (const [file, to] of Object.entries(tests)) {
    if (!/^acceptance[\w-]*\.test\.tsx?$/.test(file) || !isTestPath(to)) {
      throw fail(`has an unexpected test: ${file}`);
    }
    hidden[file] = to;
  }
  if (!Array.isArray(suites) || !suites.every(isTestPath)) throw fail("has an unexpected suite");
  return { id, title, feature, commit, tests: hidden, suites };
}

export function readTask(dir: string): Task {
  const task = parseTask(
    basename(dir),
    JSON.parse(readFileSync(join(dir, "task.json"), "utf8")) as unknown,
  );
  for (const file of ["prompt.md", ...Object.keys(task.tests)]) {
    if (!existsSync(join(dir, file))) throw new Error(`${task.id} has no ${file}`);
  }
  return task;
}

/** Every golden task, in order. Throws unless there are exactly TASK_COUNT. */
export function readTasks(root: string): Task[] {
  const tasks = readdirSync(root)
    .sort()
    .map((id) => readTask(join(root, id)));
  if (tasks.length !== TASK_COUNT) {
    throw new Error(`Expected ${String(TASK_COUNT)} tasks, found ${String(tasks.length)}`);
  }
  return tasks;
}

/** The test files to run, by app folder: hidden ones and existing suites. */
export function testRuns(task: Task): Map<string, string[]> {
  const runs = new Map<string, string[]>();
  for (const path of [...Object.values(task.tests), ...task.suites]) {
    const [, app = "", file = ""] = TEST_PATH.exec(path) ?? [];
    runs.set(app, [...(runs.get(app) ?? []), file]);
  }
  return runs;
}

/** Why the agent's changes can't be graded, given every path it touched; null if they can be. */
export function rejection(touched: readonly string[]): string | null {
  const bad = touched.filter((path) => PROTECTED.some((glob) => matchesGlob(path, glob)));
  if (bad.length === 0) return null;
  // The agent chose these names: JSON keeps each on one line, so none can pose as a log command.
  return `the agent changed protected files: ${bad.map((path) => JSON.stringify(path)).join(", ")}`;
}

/** Copies the hidden tests in and runs them, unless the changes are rejected first. */
export function grade(
  taskDir: string,
  workspace: string,
  touched: readonly string[],
): Pick<Result, "passed" | "reason"> {
  const task = readTask(taskDir);
  const rejected = rejection(touched);
  if (rejected !== null) return { passed: false, reason: rejected };
  // Copying the hidden tests in must not follow a link out of the workspace.
  const isLink = (path: string) =>
    lstatSync(join(workspace, path), { throwIfNoEntry: false })?.isSymbolicLink() === true;
  if (touched.some(isLink)) return { passed: false, reason: "the agent added a symbolic link" };
  // Vitest skips a missing file when others match, so a deleted suite would look like a pass.
  const missing = task.suites.filter((path) => !existsSync(join(workspace, path)));
  if (missing.length > 0) {
    return { passed: false, reason: `existing tests are missing: ${missing.join(", ")}` };
  }
  for (const [file, to] of Object.entries(task.tests)) {
    mkdirSync(dirname(join(workspace, to)), { recursive: true });
    cpSync(join(taskDir, file), join(workspace, to));
  }
  let passed = true;
  for (const [app, files] of testRuns(task)) {
    const run = spawnSync("pnpm", ["exec", "vitest", "run", ...files], {
      cwd: join(workspace, app),
      stdio: "inherit",
    });
    if (run.error) throw run.error;
    if (run.status !== 0) passed = false;
  }
  return { passed };
}

/** One line per task, then the score. A task with no result did not pass. */
export function scoreLines(tasks: readonly Task[], results: readonly Result[]): string[] {
  let passed = 0;
  const lines = tasks.map(({ id, title }) => {
    const result = results.find((r) => r.id === id);
    if (result?.passed) passed += 1;
    const verdict = !result ? "no result" : result.passed ? "pass" : "fail";
    const notes = [
      ...(result?.reason === undefined ? [] : [result.reason]),
      ...(result && result.agent !== "success" ? [`the agent's run ended in ${result.agent}`] : []),
    ];
    const note = notes.length > 0 ? ` (${notes.join("; ")})` : "";
    return `${verdict.padEnd(9)} ${id}: ${title}${note}`;
  });
  return [...lines, `Eval score: ${String(passed)}/${String(tasks.length)}`];
}

function readResults(dir: string): Result[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => {
      const value = JSON.parse(readFileSync(join(dir, name), "utf8")) as unknown;
      if (
        !isRecord(value) ||
        typeof value.id !== "string" ||
        typeof value.passed !== "boolean" ||
        typeof value.agent !== "string" ||
        (value.reason !== undefined && typeof value.reason !== "string")
      ) {
        throw new Error(`Unexpected result in ${name}`);
      }
      const { id, passed, agent, reason } = value;
      return { id, passed, agent, ...(reason === undefined ? {} : { reason }) };
    });
}

if (import.meta.main) {
  const [command, first, second, third, fourth] = process.argv.slice(2);
  if (command === "list" && first) {
    const tasks = readTasks(first).map(({ id, commit }) => ({ id, commit }));
    const output = process.env.GITHUB_OUTPUT;
    if (output) appendFileSync(output, `tasks=${JSON.stringify(tasks)}\n`);
    console.log(`${String(tasks.length)} golden tasks: ${tasks.map((t) => t.id).join(", ")}`);
  } else if (command === "grade" && first && second && third && fourth) {
    // Written by evals.yml: how the agent's step ended, and every path it touched, NUL-separated.
    const agent = readFileSync(join(fourth, "outcome"), "utf8");
    const touched = readFileSync(join(fourth, "touched"), "utf8").split("\0").filter(Boolean);
    const result: Result = { id: basename(first), agent, ...grade(first, second, touched) };
    writeFileSync(third, `${JSON.stringify(result)}\n`);
    const why = result.reason === undefined ? "" : ` (${result.reason})`;
    console.log(`${result.id}: ${result.passed ? "pass" : "fail"}${why}`);
  } else if (command === "score" && first && second) {
    const lines = scoreLines(readTasks(first), readResults(second));
    const summary = process.env.GITHUB_STEP_SUMMARY;
    if (summary) appendFileSync(summary, `\`\`\`text\n${lines.join("\n")}\n\`\`\`\n`);
    for (const line of lines) console.log(line);
  } else {
    throw new Error(
      "usage: evals.ts list <tasks> | grade <task> <ws> <result.json> <changes-dir> | score <tasks> <results>",
    );
  }
}
