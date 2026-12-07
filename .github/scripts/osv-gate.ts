// Dependency gate (playbook "Gates on every PR": no high or critical vulnerability with a fix).
// Reads `osv-scanner --format json` output. Fails on any high or critical vulnerability (CVSS
// >= 7.0, or the advisory's own HIGH or CRITICAL rating) that has a fixed version, and on a
// fixable one of unknown severity. Everything else is reported as a warning.
// To accept a finding, list it in osv-scanner.toml with a reason; never loosen this script.
// Usage: node .github/scripts/osv-gate.ts osv-results.json
import { readFileSync } from "node:fs";

interface OsvPackage {
  name: string;
  ecosystem?: string;
}

interface OsvVulnerability {
  id: string;
  database_specific?: { severity?: string };
  affected?: {
    package?: OsvPackage;
    ranges?: { type?: string; events?: Record<string, string>[] }[];
  }[];
}

export interface OsvReport {
  results: {
    source?: { path?: string; type?: string };
    packages: {
      package: OsvPackage & { version?: string };
      vulnerabilities: OsvVulnerability[];
      groups?: { ids: string[]; aliases?: string[]; max_severity?: string }[];
    }[];
  }[];
}

const SEVERE = new Set(["HIGH", "CRITICAL"]);
const KNOWN = new Set(["LOW", "MODERATE", "MEDIUM", "HIGH", "CRITICAL"]);

/** Fixed versions this advisory lists for this package. */
function fixesFor(vuln: OsvVulnerability, pkg: OsvPackage): string[] {
  return (vuln.affected ?? [])
    .filter((a) => a.package?.name === pkg.name)
    .flatMap((a) => a.ranges ?? [])
    .flatMap((r) => r.events ?? [])
    .map((e) => e.fixed)
    .filter((v): v is string => typeof v === "string" && v.length > 0);
}

export function evaluateOsv(report: OsvReport): { blocking: string[]; warnings: string[] } {
  if (!Array.isArray(report.results)) {
    throw new Error("Not an OSV-Scanner JSON report: no results array.");
  }
  const blocking: string[] = [];
  const warnings: string[] = [];

  for (const source of report.results) {
    for (const entry of source.packages) {
      const pkg = entry.package;
      const byId = new Map(entry.vulnerabilities.map((v) => [v.id, v]));
      // A group is one vulnerability under all its aliases; fall back to one group per advisory.
      const groups = entry.groups?.length
        ? entry.groups
        : entry.vulnerabilities.map((v) => ({ ids: [v.id], max_severity: "" }));

      for (const group of groups) {
        const vulns = group.ids.map((id) => byId.get(id)).filter((v) => v !== undefined);
        const fixes = [...new Set(vulns.flatMap((v) => fixesFor(v, pkg)))];
        const score = Number.parseFloat(group.max_severity ?? "");
        const ratings = vulns
          .map((v) => v.database_specific?.severity?.toUpperCase())
          .filter((s) => s !== undefined);

        let severity: string;
        let severe: boolean;
        if (Number.isFinite(score)) {
          severity = `CVSS ${String(score)}`;
          severe = score >= 7;
        } else if (ratings.some((r) => KNOWN.has(r))) {
          severity = ratings.join("/");
          severe = ratings.some((r) => SEVERE.has(r));
        } else {
          severity = "unknown severity";
          severe = true; // fail closed
        }

        const line = `${pkg.name}@${pkg.version ?? "?"}: ${group.ids.join(", ")} (${severity}), ${
          fixes.length > 0 ? `fixed in ${fixes.join(", ")}` : "no fix yet"
        }`;
        if (severe && fixes.length > 0) blocking.push(line);
        else warnings.push(line);
      }
    }
  }
  return { blocking: blocking.sort(), warnings: warnings.sort() };
}

if (import.meta.main) {
  const path = process.argv[2];
  if (!path) throw new Error("usage: osv-gate.ts <osv-results.json>");
  let report: OsvReport;
  try {
    report = JSON.parse(readFileSync(path, "utf8")) as OsvReport;
  } catch {
    console.error(`::error::No readable OSV-Scanner report at ${path}; the scan itself failed.`);
    process.exit(1);
  }
  const { blocking, warnings } = evaluateOsv(report);
  for (const w of warnings) console.log(`::warning::Known vulnerability (not blocking): ${w}`);
  for (const b of blocking) console.error(`::error::High or critical vulnerability with a fix: ${b}`);
  if (blocking.length > 0) process.exit(1);
  console.log(
    `Dependency gate passed: no high or critical vulnerability with a fix (${String(warnings.length)} other finding(s) reported as warnings).`,
  );
}
