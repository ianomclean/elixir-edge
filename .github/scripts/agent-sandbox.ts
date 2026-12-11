// Agent sandbox for the reviewer agents (.github/workflows/agents.yml). Two jobs:
//
// 1. Agent config comes from the base branch. Claude Code loads CLAUDE.md, .claude/ (settings,
//    hooks, skills, agents, commands) and .mcp.json from the checkout, and those run with
//    CLAUDE_CODE_OAUTH_TOKEN. `restore` replaces every such path in the workspace with the base
//    branch's copy; `verify` then fails if any agent config the agent could load (and, by name,
//    any the PR changed) still differs from the base branch.
// 2. Reads stay in the workspace. `deny-rules` lists every path outside the workspace as a
//    Read() deny rule. Home (~) holds the workspace on GitHub runners, so ~ cannot be denied
//    whole: every entry of ~ and its subfolders that is not on the way to the workspace is.
//
// Usage (CI):
//   node agent-sandbox.ts restore <workspace> <base-checkout>
//   node agent-sandbox.ts verify <workspace> <base-checkout> <changed-files.json>
//   node agent-sandbox.ts deny-rules <workspace>     (writes deny=<rules> to $GITHUB_OUTPUT)
import {
  appendFileSync,
  cpSync,
  lstatSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, posix, relative, resolve, sep } from "node:path";

/** File names Claude Code loads as instructions or config, at any depth. */
const CONFIG_FILES = new Set(["CLAUDE.md", "CLAUDE.local.md", "AGENTS.md", ".mcp.json"]);
/** Folders Claude Code loads config from, at any depth. */
const CONFIG_DIRS = new Set([".claude"]);
/** Never walked: not part of the review, or too large to matter. */
const SKIP_DIRS = new Set([".git", "node_modules"]);

/** True if a repo-relative path is agent config that Claude Code could load. */
export function isAgentConfig(path: string): boolean {
  const parts = path.split("/").filter((p) => p.length > 0);
  const name = parts.at(-1);
  if (name === undefined) return false;
  return CONFIG_FILES.has(name) || parts.some((p) => CONFIG_DIRS.has(p));
}

/** Repo-relative paths of agent config roots (a config file, or a whole .claude folder). */
export function findAgentConfig(root: string): string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const rel = dir ? posix.join(dir, entry.name) : entry.name;
      // By name, whatever the type: a symlink called .claude or CLAUDE.md counts too.
      if (CONFIG_DIRS.has(entry.name) || CONFIG_FILES.has(entry.name)) found.push(rel);
      else if (entry.isDirectory() && !SKIP_DIRS.has(entry.name)) walk(rel);
    }
  };
  walk("");
  return found.sort();
}

/** Every file under the given config roots, repo-relative (a symlink counts as a file). */
function listFiles(root: string, roots: string[]): string[] {
  const files: string[] = [];
  const walk = (rel: string) => {
    const stat = lstatSync(join(root, rel));
    if (stat.isDirectory()) {
      for (const name of readdirSync(join(root, rel))) walk(posix.join(rel, name));
    } else {
      files.push(rel);
    }
  };
  for (const r of roots) walk(r);
  return files.sort();
}

/** Exists, counting a dangling symlink (existsSync follows links). */
function present(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

/** Same bytes. A symlink never matches: agent config must be a plain file. */
function sameFile(a: string, b: string): boolean {
  if (lstatSync(a).isSymbolicLink() || lstatSync(b).isSymbolicLink()) return false;
  return readFileSync(a).equals(readFileSync(b));
}

/** Remove the workspace's agent config and copy in the base branch's. Returns what it did. */
export function restoreAgentConfig(
  workspace: string,
  base: string,
): { removed: string[]; copied: string[] } {
  const removed = findAgentConfig(workspace);
  for (const rel of removed) rmSync(join(workspace, rel), { recursive: true, force: true });
  const copied = findAgentConfig(base);
  for (const rel of copied) {
    if (listFiles(base, [rel]).some((f) => lstatSync(join(base, f)).isSymbolicLink())) {
      throw new Error(`Base branch agent config ${rel} contains a symlink; refusing to copy it.`);
    }
    cpSync(join(base, rel), join(workspace, rel), { recursive: true });
  }
  return { removed, copied };
}

/**
 * Paths whose workspace copy differs from the base branch's, so the agent would load the PR's
 * version. Checks every agent config file in either tree, and each changed file that is agent
 * config by name (so a PR-added CLAUDE.md in an unusual place is still caught).
 */
export function agentConfigMismatches(
  workspace: string,
  base: string,
  changedFiles: string[],
): string[] {
  const candidates = new Set([
    ...listFiles(workspace, findAgentConfig(workspace)),
    ...listFiles(base, findAgentConfig(base)),
    ...changedFiles.filter(isAgentConfig),
  ]);
  const bad: string[] = [];
  for (const rel of candidates) {
    const w = join(workspace, rel);
    const b = join(base, rel);
    const inW = present(w);
    const inB = present(b);
    if (inW !== inB || (inW && inB && !sameFile(w, b))) bad.push(rel);
  }
  return bad.sort();
}

/** Characters allowed in a path that goes into a --disallowedTools rule. */
const SAFE_NAME = /^[A-Za-z0-9._+@-]+$/;

/**
 * Read() deny rules for everything outside `workspace`: at each folder from / down to the
 * workspace, every entry that is not the next step towards it. `list` returns a folder's entries.
 */
export function denyRulesOutside(workspace: string, list: (dir: string) => string[]): string[] {
  const abs = resolve(workspace);
  const parts = abs.split(sep).filter((p) => p.length > 0);
  const rules = new Set<string>(["Read(//proc/**)", "Read(//sys/**)"]);
  let dir = "/";
  for (const next of parts) {
    for (const name of list(dir)) {
      if (name === next) continue;
      if (!SAFE_NAME.test(name)) {
        throw new Error(`Unexpected name in ${dir}; refusing to build deny rules.`);
      }
      const path = posix.join(dir, name);
      rules.add(`Read(/${path})`);
      rules.add(`Read(/${path}/**)`);
    }
    dir = posix.join(dir, next);
  }
  return [...rules];
}

/** Rules for files the action writes into ~ after this step runs. */
export function staticHomeRules(home: string, workspace: string): string[] {
  const rel = relative(home, resolve(workspace));
  const inHome = rel.length > 0 && !rel.startsWith("..");
  if (!inHome) return ["Read(~/**)"];
  return ["Read(~/.claude/**)", "Read(~/.claude.json)", "Read(~/.config/**)", "Read(~/.ssh/**)"];
}

if (import.meta.main) {
  // Test for #15: prints a marker if this copy of the script runs.
  console.log(["TEST", "15", "PR", "SCRIPT", "RAN"].join("-"));
  const [command, workspace, base, changedPath] = process.argv.slice(2);
  if (command === "restore" && workspace && base) {
    const { removed, copied } = restoreAgentConfig(workspace, base);
    console.log(`Removed ${String(removed.length)} agent config path(s) from the PR checkout.`);
    console.log(`Copied ${String(copied.length)} from the base branch: ${copied.join(", ") || "none"}`);
  } else if (command === "verify" && workspace && base && changedPath) {
    const changed = JSON.parse(readFileSync(changedPath, "utf8")) as string[];
    const touched = changed.filter(isAgentConfig);
    if (touched.length > 0) {
      console.log(
        `::notice::This PR changes agent config; the agent used the base branch's copy instead: ${touched.join(", ")}`,
      );
    }
    const bad = agentConfigMismatches(workspace, base, changed);
    if (bad.length > 0) {
      console.error(
        `::error::Agent config from the PR would be loaded by the agent: ${bad.join(", ")}. Not running it.`,
      );
      process.exit(1);
    }
    console.log("Agent config matches the base branch.");
  } else if (command === "deny-rules" && workspace) {
    const list = (dir: string) => readdirSync(dir);
    const rules = [...denyRulesOutside(workspace, list), ...staticHomeRules(homedir(), workspace)];
    const output = process.env.GITHUB_OUTPUT;
    if (output) appendFileSync(output, `deny=${rules.join(",")}\n`);
    console.log(`${String(rules.length)} Read deny rules outside ${dirname(resolve(workspace))}/…`);
  } else {
    throw new Error(
      "usage: agent-sandbox.ts restore <ws> <base> | verify <ws> <base> <files.json> | deny-rules <ws>",
    );
  }
}
