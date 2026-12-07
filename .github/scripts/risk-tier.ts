// Risk tier (playbook "Risk tiers"): the highest tier of any changed file, from factory/policy.yml.
// Tests inherit the tier of the code they test. The workflow runs this from the base branch, so a
// PR can never change the policy or this script to lower its own tier.
//
// Usage (CI): node risk-tier.ts <policy.json> <files.json>
//   env RENOVATE_PATCH=true|false, KILL_SWITCH=true|false, DRAFT=true|false
//   Writes tier, max_tier and auto_merge to $GITHUB_OUTPUT and a table to $GITHUB_STEP_SUMMARY.
import { appendFileSync, readFileSync } from "node:fs";

export interface Policy {
  autonomy_level: number;
  /** Tier number (as a string key) -> path globs. */
  tiers: Record<string, string[]>;
  default_tier: number;
  /** Autonomy level -> highest tier that may auto-merge (-1: none). */
  auto_merge_max_tier: Record<string, number>;
  exceptions?: { renovate_patch_as_tier0?: boolean };
  kill_switch_label?: string;
}

export interface FileTier {
  path: string;
  tier: number;
  /** For a test, the code path whose tier it inherited. */
  via?: string;
}

/** Glob to RegExp: `**` spans folders, `*` and `?` stay inside one path segment. */
export function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const ch = glob.charAt(i);
    if (glob.startsWith("**/", i)) {
      re += "(?:.*/)?";
      i += 2;
    } else if (glob.startsWith("**", i)) {
      re += ".*";
      i += 1;
    } else if (ch === "*") {
      re += "[^/]*";
    } else if (ch === "?") {
      re += "[^/]";
    } else {
      re += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`^${re}$`);
}

const TEST_NAME = /\.(test|spec)(\.[cm]?[jt]sx?)$/;

/** The code a test file tests, or null if the path is not a test. */
export function codePathForTest(path: string): string | null {
  const inTestDir = /^apps\/([^/]+)\/test\/(.+)$/.exec(path);
  if (inTestDir) return `apps/${inTestDir[1] ?? ""}/src/${(inTestDir[2] ?? "").replace(TEST_NAME, "$2")}`;
  if (TEST_NAME.test(path)) return path.replace(TEST_NAME, "$2");
  return null;
}

function tierOfPath(path: string, policy: Policy): number {
  let tier: number | undefined;
  for (const [key, globs] of Object.entries(policy.tiers)) {
    const t = Number(key);
    if (globs.some((g) => globToRegExp(g).test(path)) && (tier === undefined || t > tier)) tier = t;
  }
  return tier ?? policy.default_tier;
}

const PACKAGE_FILES = ["package.json", "**/package.json", "pnpm-lock.yaml"].map(globToRegExp);

export function computeTier(
  files: string[],
  policy: Policy,
  options: { renovatePatch: boolean },
): { tier: number; files: FileTier[] } {
  const tiers: FileTier[] = files.map((path) => {
    const code = codePathForTest(path);
    return code === null
      ? { path, tier: tierOfPath(path, policy) }
      : { path, tier: tierOfPath(code, policy), via: code };
  });

  const renovateException =
    options.renovatePatch &&
    policy.exceptions?.renovate_patch_as_tier0 === true &&
    files.length > 0 &&
    files.every((f) => PACKAGE_FILES.some((re) => re.test(f)));
  if (renovateException) return { tier: 0, files: tiers.map((f) => ({ ...f, tier: 0 })) };

  // An empty change list falls back to the default tier: never lower than we can justify.
  const tier = tiers.length === 0 ? policy.default_tier : Math.max(...tiers.map((f) => f.tier));
  return { tier, files: tiers };
}

/** The highest tier that may auto-merge at the current autonomy level; -1 means none. */
export function maxAutoMergeTier(policy: Policy): number {
  return policy.auto_merge_max_tier[String(policy.autonomy_level)] ?? -1;
}

export function autoMergeAllowed(
  tier: number,
  policy: Policy,
  state: { killSwitch: boolean; draft: boolean },
): boolean {
  if (state.killSwitch || state.draft) return false;
  const max = maxAutoMergeTier(policy);
  return max >= 0 && tier <= max;
}

const WHO_MERGES: Record<number, string> = {
  0: "auto-merge when green (from L2)",
  1: "auto-merge when green and both reviewer agents approve (from L3)",
  2: "Ian approves",
  3: "Ian approves after reading the diff; agent approvals don't count",
};

if (import.meta.main) {
  const [policyPath, filesPath] = process.argv.slice(2);
  if (!policyPath || !filesPath) throw new Error("usage: risk-tier.ts <policy.json> <files.json>");
  const policy = JSON.parse(readFileSync(policyPath, "utf8")) as Policy;
  const files = JSON.parse(readFileSync(filesPath, "utf8")) as string[];
  const flag = (name: string) => process.env[name] === "true";

  const result = computeTier(files, policy, { renovatePatch: flag("RENOVATE_PATCH") });
  const max = maxAutoMergeTier(policy);
  const autoMerge = autoMergeAllowed(result.tier, policy, {
    killSwitch: flag("KILL_SWITCH"),
    draft: flag("DRAFT"),
  });

  const output = process.env.GITHUB_OUTPUT;
  if (output) {
    appendFileSync(output, `tier=${String(result.tier)}\nmax_tier=${String(max)}\n`);
    appendFileSync(output, `auto_merge=${String(autoMerge)}\n`);
    appendFileSync(output, `who_merges=${WHO_MERGES[result.tier] ?? "Ian approves"}\n`);
  }

  const lines = [
    `## Risk tier: T${String(result.tier)}`,
    "",
    `**Who merges:** ${WHO_MERGES[result.tier] ?? "Ian approves"}.`,
    `**Autonomy level:** L${String(policy.autonomy_level)}, auto-merge up to ${max < 0 ? "no tier" : `T${String(max)}`}.`,
    `**Auto-merge:** ${autoMerge ? "enabled" : "off"}${flag("KILL_SWITCH") ? " (factory-stop is on)" : ""}${flag("DRAFT") ? " (draft)" : ""}.`,
    flag("RENOVATE_PATCH") ? "**Renovate patch:** package files only count as T0." : "",
    "",
    "| Tier | File | Inherited from |",
    "| --- | --- | --- |",
    ...[...result.files]
      .sort((a, b) => b.tier - a.tier || a.path.localeCompare(b.path))
      .map((f) => `| T${String(f.tier)} | \`${f.path}\` | ${f.via ? `\`${f.via}\`` : ""} |`),
  ];
  const summary = lines.join("\n");
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  console.log(summary);
}
