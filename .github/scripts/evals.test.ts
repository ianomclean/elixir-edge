import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  grade,
  parseTask,
  PROTECTED,
  readTasks,
  rejection,
  scoreLines,
  TASK_COUNT,
  testRuns,
  type Result,
} from "./evals.ts";

const ROOT = join(import.meta.dirname, "../../factory/evals/tasks");
const valid = {
  title: "A task",
  feature: "F1",
  commit: "a".repeat(40),
  tests: { "acceptance.test.ts": "apps/api/test/fun/acceptance.test.ts" },
  suites: ["apps/web/src/lib/format.test.ts"],
};

describe("parseTask", () => {
  it("accepts a valid task", () => {
    assert.deepEqual(parseTask("01-a-task", valid), { id: "01-a-task", ...valid });
  });

  it("rejects anything else", () => {
    const bad: [string, unknown][] = [
      ["a-task", valid],
      ["01-a-task", null],
      ["01-a-task", { ...valid, title: "" }],
      ["01-a-task", { ...valid, feature: "fun" }],
      ["01-a-task", { ...valid, commit: "main" }],
      ["01-a-task", { ...valid, tests: {} }],
      ["01-a-task", { ...valid, tests: { "task.json": "apps/api/test/a.test.ts" } }],
      ["01-a-task", { ...valid, tests: { "acceptance.test.ts": "../a.test.ts" } }],
      ["01-a-task", { ...valid, tests: { "acceptance.test.ts": "apps/api/../../a.test.ts" } }],
      ["01-a-task", { ...valid, suites: ["--config=x"] }],
    ];
    for (const [id, value] of bad) assert.throws(() => parseTask(id, value), JSON.stringify(value));
  });
});

describe("the golden tasks", () => {
  it("are ten, each with a prompt that doesn't mention its hidden test", () => {
    const tasks = readTasks(ROOT);
    assert.equal(tasks.length, TASK_COUNT);
    for (const { id } of tasks) {
      const prompt = readFileSync(join(ROOT, id, "prompt.md"), "utf8");
      assert.doesNotMatch(prompt, /acceptance|hidden|golden|\bevals?\b/i, id);
    }
  });
});

describe("testRuns", () => {
  it("groups hidden tests and suites by app", () => {
    assert.deepEqual(
      [...testRuns(parseTask("01-a-task", valid))],
      [
        ["apps/api", ["test/fun/acceptance.test.ts"]],
        ["apps/web", ["src/lib/format.test.ts"]],
      ],
    );
  });
});

describe("changes to protected files", () => {
  it("are rejected, naming the file", () => {
    for (const path of [
      "package.json",
      "apps/api/package.json",
      "pnpm-lock.yaml",
      "apps/api/vitest.config.ts",
      "apps/api/vitest.mutation.config.ts",
      "apps/web/vite.config.ts",
      "apps/web/vitest.config.js",
      "vitest.workspace.ts",
      "tsconfig.base.json",
      "apps/api/tsconfig.node.json",
      "apps/api/test/apply-migrations.ts",
    ]) {
      assert.equal(
        rejection(["apps/api/src/fun/badges.ts", path]),
        `the agent changed protected files: "${path}"`,
      );
    }
  });

  it("leave ordinary changes alone", () => {
    const paths = ["apps/api/src/fun/badges.ts", "apps/api/test/fun/badges.test.ts", "docs/a.md"];
    assert.equal(rejection(paths), null);
    assert.equal(rejection([]), null);
  });

  it("fail the task before any test runs", () => {
    // The workspace doesn't exist, so getting as far as the tests would give another reason.
    const result = grade(join(ROOT, "01-badge-rule"), "/nonexistent", ["package.json"]);
    assert.deepEqual(result, {
      passed: false,
      reason: 'the agent changed protected files: "package.json"',
    });
  });

  it("include any symbolic link", () => {
    const workspace = mkdtempSync(join(tmpdir(), "evals-"));
    try {
      symlinkSync(tmpdir(), join(workspace, "linked"));
      const result = grade(join(ROOT, "01-badge-rule"), workspace, ["linked"]);
      assert.deepEqual(result, { passed: false, reason: "the agent added a symbolic link" });
    } finally {
      rmSync(workspace, { recursive: true });
    }
  });

  it("are dropped from the patch by evals.yml, from the same list", () => {
    const workflow = readFileSync(join(import.meta.dirname, "../workflows/evals.yml"), "utf8");
    const dropped = [...workflow.matchAll(/^ +':\(exclude,glob\)([^']+)' \\$/gm)].map((m) => m[1]);
    assert.deepEqual(dropped, PROTECTED);
  });

  it("include every Vitest setup file", () => {
    const config = readFileSync(join(ROOT, "../../../apps/api/vitest.config.ts"), "utf8");
    const files = [...config.matchAll(/setupFiles: \["\.\/([^"]+)"\]/g)].map((m) => m[1] ?? "");
    assert.equal(files.length, 1);
    for (const file of files) assert.notEqual(rejection([`apps/api/${file}`]), null);
  });
});

describe("scoreLines", () => {
  const tasks = ["01-a", "02-b", "03-c"].map((id) => parseTask(id, valid));
  const result = (id: string, passed: boolean, agent = "success"): Result => ({
    id,
    passed,
    agent,
  });

  it("says why a task was rejected", () => {
    const reason = 'the agent changed protected files: "package.json"';
    assert.equal(
      scoreLines(tasks, [{ ...result("01-a", false), reason }])[0],
      `fail      01-a: A task (${reason})`,
    );
  });

  it("ends with the score, and counts a task with no result as not passed", () => {
    assert.deepEqual(scoreLines(tasks, [result("03-c", true), result("01-a", false, "failure")]), [
      "fail      01-a: A task (the agent's run ended in failure)",
      "no result 02-b: A task",
      "pass      03-c: A task",
      "Eval score: 1/3",
    ]);
  });
});
