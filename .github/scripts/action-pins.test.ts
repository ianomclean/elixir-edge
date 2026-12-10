import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkActionPins, parseWorkflow, type ActionPin, type TagApi } from "./action-pins.ts";

// Synthetic SHAs, built at runtime so the source holds no real-looking pins.
const sha = (c: string) => c.repeat(40);
const COMMIT = sha("a");
const TAG_OBJECT = sha("b");
const FORK_COMMIT = sha("c");

/** A fake GitHub API: owner/repo -> tag -> what the tag ref peels through. */
function fakeApi(tags: Record<string, Record<string, { commit: string; tagObjects: string[] }>>) {
  const calls: string[] = [];
  const api: TagApi = {
    peelTag: (owner, repo, tag) => {
      calls.push(`${owner}/${repo}@${tag}`);
      return Promise.resolve(tags[`${owner}/${repo}`]?.[tag] ?? null);
    },
  };
  return { api, calls };
}

const pin = (ref: string, comment?: string): ActionPin => ({
  file: ".github/workflows/x.yml",
  line: 7,
  owner: "acme",
  repo: "tool",
  path: "upload",
  ref,
  ...(comment === undefined ? {} : { comment }),
});

describe("parseWorkflow", () => {
  it("reads action pins, with sub-paths, quotes and version comments", () => {
    const text = [
      "jobs:",
      "  a:",
      "    steps:",
      `      - uses: actions/checkout@${COMMIT} # v7.0.1`,
      `      - uses: "github/codeql-action/upload-sarif@${COMMIT}" # v4.39.5`,
      `        uses: owner/repo@${COMMIT}   #   v1.2.3`,
    ].join("\n");
    const { actions, problems } = parseWorkflow("w.yml", text);
    assert.deepEqual(problems, []);
    assert.deepEqual(
      actions.map((a) => [a.owner, a.repo, a.path, a.ref, a.comment, a.line]),
      [
        ["actions", "checkout", "", COMMIT, "v7.0.1", 4],
        ["github", "codeql-action", "upload-sarif", COMMIT, "v4.39.5", 5],
        ["owner", "repo", "", COMMIT, "v1.2.3", 6],
      ],
    );
  });

  it("ignores local actions and comment lines", () => {
    const text = ["      - uses: ./.github/actions/local", "      # uses: some/thing@main"].join("\n");
    assert.deepEqual(parseWorkflow("w.yml", text), { actions: [], problems: [] });
  });

  it("rejects a tag or branch ref instead of a full commit SHA", () => {
    const { problems } = parseWorkflow("w.yml", "      - uses: actions/checkout@v7 # v7");
    assert.equal(problems.length, 1);
    assert.match(problems[0] ?? "", /w\.yml:1: actions\/checkout@v7 is not pinned to a full commit SHA/);
  });

  it("rejects a SHA pin with no version comment", () => {
    const { problems } = parseWorkflow("w.yml", `      - uses: actions/checkout@${COMMIT}`);
    assert.match(problems[0] ?? "", /no version comment/);
  });

  it("requires container images to be pinned by digest", () => {
    const digest = "d".repeat(64);
    const ok = `    container:\n      image: semgrep/semgrep:1.188.0@sha256:${digest}`;
    assert.deepEqual(parseWorkflow("w.yml", ok).problems, []);
    const bad = parseWorkflow("w.yml", "    container:\n      image: semgrep/semgrep:latest");
    assert.match(bad.problems[0] ?? "", /w\.yml:2: .*semgrep\/semgrep:latest.* not pinned by digest/);
    const docker = parseWorkflow("w.yml", "      - uses: docker://alpine:3");
    assert.match(docker.problems[0] ?? "", /not pinned by digest/);
  });
});

describe("checkActionPins", () => {
  const tags = { "acme/tool": { "v1.0.0": { commit: COMMIT, tagObjects: [TAG_OBJECT] } } };

  it("passes a pin that is exactly the commit its release tag points to", async () => {
    const { api } = fakeApi(tags);
    assert.deepEqual(await checkActionPins([pin(COMMIT, "v1.0.0")], api), []);
  });

  it("fails a pin to the annotated tag object, naming the commit to use", async () => {
    const { api } = fakeApi(tags);
    const problems = await checkActionPins([pin(TAG_OBJECT, "v1.0.0")], api);
    assert.equal(problems.length, 1);
    assert.match(problems[0] ?? "", /annotated tag object/);
    assert.ok(problems[0]?.includes(COMMIT), "names the commit SHA to pin instead");
  });

  it("fails a commit that is not the release tag's commit (a fork or impostor commit)", async () => {
    const { api } = fakeApi(tags);
    const problems = await checkActionPins([pin(FORK_COMMIT, "v1.0.0")], api);
    assert.match(problems[0] ?? "", /not the commit of acme\/tool tag v1\.0\.0/);
    assert.match(problems[0] ?? "", /\.github\/workflows\/x\.yml:7/);
  });

  it("fails when the version comment is not a tag of the upstream repository", async () => {
    const { api } = fakeApi(tags);
    const problems = await checkActionPins([pin(COMMIT, "v9.9.9")], api);
    assert.match(problems[0] ?? "", /no tag v9\.9\.9 in acme\/tool/);
  });

  it("looks each repository and tag up once, however many workflows use it", async () => {
    const { api, calls } = fakeApi(tags);
    await checkActionPins([pin(COMMIT, "v1.0.0"), pin(COMMIT, "v1.0.0")], api);
    assert.deepEqual(calls, ["acme/tool@v1.0.0"]);
  });

  it("fails closed when the API errors", async () => {
    const api: TagApi = { peelTag: () => Promise.reject(new Error("HTTP 500")) };
    const problems = await checkActionPins([pin(COMMIT, "v1.0.0")], api);
    assert.match(problems[0] ?? "", /could not be checked: HTTP 500/);
  });
});
