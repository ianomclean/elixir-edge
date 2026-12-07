import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CREDENTIAL_PATTERNS,
  decide,
  INVALID,
  parseVerdict,
  renderBody,
  safe,
  type Verdict,
} from "./agent-verdict.ts";

const ok: Verdict = {
  verdict: "approve",
  summary: "Looks fine.",
  findings: [{ severity: "minor", file: "apps/web/src/a.ts", line: 3, issue: "Nit." }],
};

/** A fake token body, built at runtime so no token-shaped literal sits in the source. */
const body = "X".repeat(30);

describe("parseVerdict", () => {
  it("accepts a well-formed verdict", () => {
    assert.deepEqual(parseVerdict(JSON.stringify(ok)), ok);
  });
  it("rejects anything else as INVALID (request_changes)", () => {
    for (const raw of [
      "",
      "not json",
      "null",
      "[]",
      JSON.stringify({ ...ok, verdict: "lgtm" }),
      JSON.stringify({ ...ok, summary: 1 }),
      JSON.stringify({ ...ok, findings: {} }),
      JSON.stringify({ ...ok, findings: [{ severity: "critical", issue: "x" }] }),
      JSON.stringify({ ...ok, findings: [{ severity: "minor" }] }),
      JSON.stringify({ ...ok, findings: [{ severity: "minor", issue: "x", line: 1.5 }] }),
    ]) {
      assert.equal(parseVerdict(raw), INVALID, raw);
    }
    assert.equal(INVALID.verdict, "request_changes");
  });
});

describe("decide: credential check", () => {
  it("withholds a token-shaped value and names only the pattern", () => {
    for (const [prefix, name] of [
      ["sk-ant-", "anthropic_key"],
      ["ghp_", "github_token"],
      ["github_pat_", "github_pat"],
    ] as const) {
      const secret = prefix + body;
      const raw = JSON.stringify({ ...ok, findings: [{ severity: "minor", issue: `leak ${secret}` }] });
      const { verdict, patterns } = decide(raw);
      assert.deepEqual(patterns, [name]);
      assert.equal(verdict.verdict, "request_changes");
      assert.match(verdict.summary, new RegExp(name));
      assert.ok(!renderBody(verdict, { title: "T", role: "r", sha: "abc" }).includes(secret));
    }
  });

  it("checks file paths and the summary too", () => {
    assert.deepEqual(decide(JSON.stringify({ ...ok, summary: "ghs_" + body })).patterns, [
      "github_token",
    ]);
    const inFile = { ...ok, findings: [{ severity: "minor", file: "sk-ant-" + body, issue: "x" }] };
    assert.deepEqual(decide(JSON.stringify(inFile)).patterns, ["anthropic_key"]);
  });

  it("does not match quoted prefixes or the patterns themselves (PR #8 false positive)", () => {
    const quoted = [
      "The check greps for `sk-ant-`, `gh[opsu]_` and `github_pat_`.",
      "grep -q -E 'sk-ant-|gh[opsu]_[A-Za-z0-9]{20,}|github_pat_' verdict.json",
      ...CREDENTIAL_PATTERNS.map((p) => p.re.source),
    ].join("\n");
    const { verdict, patterns } = decide(JSON.stringify({ ...ok, summary: quoted }));
    assert.deepEqual(patterns, []);
    assert.equal(verdict.verdict, "approve");
  });
});

describe("safe", () => {
  it("breaks @-mentions, including teams", () => {
    const out = safe("ping @octocat and @org/team");
    assert.ok(!/@[A-Za-z]/.test(out));
  });
  it("escapes HTML, including comments and img tags", () => {
    const out = safe('<img src=x onerror=alert(1)> <!-- agents:reviewer --> <a href="y">');
    assert.ok(!out.includes("<"));
    assert.ok(!out.includes(">"));
  });
  it("turns images and links into text and defangs bare URLs", () => {
    const out = safe("![x](https://evil.test/p.png) [click](http://evil.test) [r][1] www.evil.test");
    assert.ok(!out.includes("!["));
    assert.ok(!out.includes("]("));
    assert.ok(!out.includes("]["));
    assert.ok(!/https?:\/\//.test(out));
    assert.ok(!out.includes("www."));
  });
});

describe("renderBody", () => {
  it("keeps every finding inside its table row", () => {
    const v: Verdict = {
      verdict: "request_changes",
      summary: "s",
      findings: [{ severity: "major", file: "a`|b.ts", line: 9, issue: "line 1\n| x | y |\nline 3" }],
    };
    const out = renderBody(v, { title: "Reviewer agent", role: "reviewer", sha: "0123456789" });
    const rows = out.split("\n").filter((l) => l.startsWith("| major"));
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.split(/(?<!\\)\|/).length, 5); // 3 cells between 4 pipes
    assert.ok(out.includes("(commit 0123456)"));
    assert.ok(out.startsWith("<!-- agents:reviewer -->\n**Reviewer agent: request changes**"));
  });
});
