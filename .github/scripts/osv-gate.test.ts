import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateOsv, type OsvReport } from "./osv-gate.ts";

/** One npm package with one advisory, shaped like `osv-scanner --format json`. */
function report(opts: {
  name?: string;
  score?: string;
  dbSeverity?: string;
  fixed?: string | null;
}): OsvReport {
  const name = opts.name ?? "ws";
  const events: Record<string, string>[] = [{ introduced: "8.0.0" }];
  if (opts.fixed !== null) events.push({ fixed: opts.fixed ?? "8.23.0" });
  return {
    results: [
      {
        source: { path: "/github/workspace/pnpm-lock.yaml", type: "lockfile" },
        packages: [
          {
            package: { name, version: "8.21.0", ecosystem: "npm" },
            vulnerabilities: [
              {
                id: "GHSA-aaaa-bbbb-cccc",
                ...(opts.dbSeverity ? { database_specific: { severity: opts.dbSeverity } } : {}),
                affected: [
                  {
                    package: { name, ecosystem: "npm" },
                    ranges: [{ type: "SEMVER", events }],
                  },
                ],
              },
            ],
            groups: [
              {
                ids: ["GHSA-aaaa-bbbb-cccc"],
                aliases: ["GHSA-aaaa-bbbb-cccc"],
                max_severity: opts.score ?? "",
              },
            ],
          },
        ],
      },
    ],
  };
}

describe("evaluateOsv", () => {
  it("passes a clean report", () => {
    const result = evaluateOsv({ results: [] });
    assert.deepEqual(result, { blocking: [], warnings: [] });
  });

  it("blocks a high vulnerability that has a fix", () => {
    const { blocking, warnings } = evaluateOsv(report({ score: "7.5" }));
    assert.equal(blocking.length, 1);
    assert.match(blocking[0] ?? "", /ws@8\.21\.0.*GHSA-aaaa-bbbb-cccc.*7\.5.*8\.23\.0/);
    assert.deepEqual(warnings, []);
  });

  it("blocks a critical vulnerability that has a fix", () => {
    assert.equal(evaluateOsv(report({ score: "9.8" })).blocking.length, 1);
  });

  it("only warns about a medium vulnerability, even with a fix", () => {
    const { blocking, warnings } = evaluateOsv(report({ score: "6.9" }));
    assert.deepEqual(blocking, []);
    assert.equal(warnings.length, 1);
  });

  it("only warns about a high vulnerability with no fix yet", () => {
    const { blocking, warnings } = evaluateOsv(report({ score: "8.1", fixed: null }));
    assert.deepEqual(blocking, []);
    assert.match(warnings[0] ?? "", /no fix/);
  });

  it("uses the advisory's own severity when there is no CVSS score", () => {
    assert.equal(evaluateOsv(report({ dbSeverity: "HIGH" })).blocking.length, 1);
    assert.equal(evaluateOsv(report({ dbSeverity: "MODERATE" })).blocking.length, 0);
  });

  it("blocks a fixable vulnerability of unknown severity (fails closed)", () => {
    const { blocking } = evaluateOsv(report({}));
    assert.match(blocking[0] ?? "", /unknown severity/);
  });

  it("ignores fixes listed for a different package", () => {
    const r = report({ score: "7.5" });
    const affected = r.results[0]?.packages[0]?.vulnerabilities[0]?.affected?.[0];
    if (affected) affected.package = { name: "other", ecosystem: "npm" };
    const { blocking, warnings } = evaluateOsv(r);
    assert.deepEqual(blocking, []);
    assert.equal(warnings.length, 1);
  });

  it("throws on output that isn't an OSV report, so the gate cannot pass by accident", () => {
    assert.throws(() => evaluateOsv({} as OsvReport));
  });
});
