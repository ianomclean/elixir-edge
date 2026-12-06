// Licence allowlist gate. Reads `pnpm licenses list --json` on stdin and the allowlist in
// .github/licences.json, and fails if any installed package has a licence outside the list.
// Usage: pnpm licenses list --json --recursive | node .github/scripts/licences.ts
// (--recursive matters: without it pnpm reports only the root package's dependencies.)
import { readFileSync } from "node:fs";

export interface LicenceConfig {
  /** SPDX identifiers that are always fine. */
  allowed: string[];
  /** Package-name globs allowed despite their licence, each with the reason. */
  exceptions: Record<string, string>;
}

interface PackageInfo {
  name: string;
  versions?: string[];
}

/** pnpm's report: licence expression -> packages under it. */
export type LicenceReport = Record<string, PackageInfo[]>;

/** True if an SPDX expression is allowed: any OR branch, with every AND part allowed. */
export function isAllowed(expression: string, allowed: string[]): boolean {
  const clean = expression.replace(/[()]/g, " ").trim();
  return clean
    .split(/\s+OR\s+/)
    .some((branch) => branch.split(/\s+AND\s+/).every((id) => allowed.includes(id.trim())));
}

const globToRegExp = (glob: string) =>
  new RegExp(`^${glob.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);

export function checkLicences(report: LicenceReport, config: LicenceConfig): string[] {
  const exceptions = Object.keys(config.exceptions).map(globToRegExp);
  const problems: string[] = [];
  for (const [licence, packages] of Object.entries(report)) {
    if (isAllowed(licence, config.allowed)) continue;
    for (const pkg of packages) {
      if (exceptions.some((re) => re.test(pkg.name))) continue;
      const version = pkg.versions?.length ? `@${pkg.versions.join(",")}` : "";
      problems.push(`${pkg.name}${version}: ${licence}`);
    }
  }
  return problems.sort();
}

if (import.meta.main) {
  const report = JSON.parse(readFileSync(0, "utf8")) as LicenceReport;
  const config = JSON.parse(
    readFileSync(new URL("../licences.json", import.meta.url), "utf8"),
  ) as LicenceConfig;
  const total = Object.values(report).reduce((n, pkgs) => n + pkgs.length, 0);
  if (total === 0) {
    console.error("::error::The licence report is empty; is node_modules installed?");
    process.exit(1);
  }
  const problems = checkLicences(report, config);
  if (problems.length > 0) {
    for (const p of problems) console.error(`::error::Licence not on the allowlist: ${p}`);
    process.exit(1);
  }
  console.log(`Licence check passed: ${String(total)} packages, all on the allowlist.`);
}
