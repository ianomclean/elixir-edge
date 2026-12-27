import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parseTask, readTasks, scoreLines, TASK_COUNT, testRuns, type Result } from "./evals.ts";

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

describe("scoreLines", () => {
  const tasks = ["01-a", "02-b", "03-c"].map((id) => parseTask(id, valid));
  const result = (id: string, passed: boolean, agent = "success"): Result => ({
    id,
    passed,
    agent,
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
