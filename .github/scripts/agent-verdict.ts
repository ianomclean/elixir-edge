// Reviewer agent verdict (.github/workflows/agents.yml, post job). The verdict is AI output, so
// (CLAUDE.md) it is treated as untrusted data:
// 1. Validate its shape; anything else becomes request_changes ("no valid verdict").
// 2. Withhold it if it holds anything token-shaped. Only the pattern's name is ever reported,
//    never the value. Each pattern needs a token body after its prefix, so a reviewer quoting
//    a prefix or this script's regexes is not a match.
// 3. Neutralise the text before posting: no @-mentions, HTML, images, links or table breakouts.
//
// Usage (CI): node agent-verdict.ts <verdict.json> <body.md>
//   env TITLE, ROLE, SHA. Writes verdict=approve|request_changes to $GITHUB_OUTPUT.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

export type Severity = "blocker" | "major" | "minor";

export interface Finding {
  severity: Severity;
  file?: string;
  line?: number;
  issue: string;
}

export interface Verdict {
  verdict: "approve" | "request_changes";
  summary: string;
  findings: Finding[];
}

const SEVERITIES = new Set<unknown>(["blocker", "major", "minor"]);

export const INVALID: Verdict = {
  verdict: "request_changes",
  summary:
    "The agent did not return a valid verdict (it may have run out of turns or failed). Re-run the job, or review this PR yourself.",
  findings: [],
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isFinding(v: unknown): v is Finding {
  return (
    isRecord(v) &&
    SEVERITIES.has(v.severity) &&
    typeof v.issue === "string" &&
    (v.file === undefined || typeof v.file === "string") &&
    (v.line === undefined || Number.isInteger(v.line))
  );
}

/** The verdict if `raw` is a well-formed one, else INVALID. */
export function parseVerdict(raw: string): Verdict {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return INVALID;
  }
  if (
    !isRecord(v) ||
    (v.verdict !== "approve" && v.verdict !== "request_changes") ||
    typeof v.summary !== "string" ||
    !Array.isArray(v.findings) ||
    !v.findings.every(isFinding)
  ) {
    return INVALID;
  }
  return { verdict: v.verdict, summary: v.summary, findings: v.findings };
}

/** Token-shaped credentials, by name. */
export const CREDENTIAL_PATTERNS: readonly { name: string; re: RegExp }[] = [
  { name: "anthropic_key", re: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: "github_token", re: /gh[opsu]_[A-Za-z0-9]{20,}/ },
  { name: "github_pat", re: /github_pat_[A-Za-z0-9_]{20,}/ },
];

/** Names of the patterns that match anywhere in the verdict's text. Never the matched values. */
export function credentialPatterns(v: Verdict): string[] {
  const text = [v.summary, ...v.findings.flatMap((f) => [f.file ?? "", f.issue])].join("\n");
  return CREDENTIAL_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.name);
}

export function withheld(patterns: string[]): Verdict {
  return {
    verdict: "request_changes",
    summary: `The verdict was withheld because it matched the credential pattern(s): ${patterns.join(", ")}. Treat this PR as suspicious and review it yourself.`,
    findings: [],
  };
}

/**
 * Neutralise AI text for a GitHub comment: escape HTML; break @-mentions with a zero-width
 * space; turn images and links into plain text; defang bare URLs so GitHub does not link them.
 */
export function safe(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/@/g, "@​")
    .replace(/!\[/g, "!\\[")
    .replace(/\]\(/g, "]\\(")
    .replace(/\]\[/g, "]\\[")
    .replace(/\b(https?|ftp):\/\//gi, "$1[:]//")
    .replace(/\bwww\./gi, "www[.]");
}

/** One table cell: safe, on one line, no pipes or backticks that could break the table. */
function cell(text: string): string {
  return safe(text).replace(/\r?\n/g, " ").replace(/\|/g, "\\|");
}

export function renderBody(v: Verdict, opts: { title: string; role: string; sha: string }): string {
  const outcome = v.verdict === "approve" ? "approve" : "request changes";
  const lines = [
    `<!-- agents:${opts.role} -->`,
    `**${opts.title}: ${outcome}** (commit ${opts.sha.slice(0, 7)})`,
    "",
    "> AI-written review. It is evidence, not fact; for tier 2 and 3, Ian decides.",
    "",
    safe(v.summary),
  ];
  if (v.findings.length > 0) {
    lines.push("", "| Severity | Where | Finding |", "| --- | --- | --- |");
    for (const f of v.findings) {
      const where = f.file
        ? `\`${cell(f.file).replace(/`/g, "")}${f.line === undefined ? "" : `:${String(f.line)}`}\``
        : "";
      lines.push(`| ${f.severity} | ${where} | ${cell(f.issue)} |`);
    }
  }
  return lines.join("\n") + "\n";
}

/** The verdict to post: validated, then withheld if it looks like it carries a credential. */
export function decide(raw: string): { verdict: Verdict; patterns: string[] } {
  const parsed = parseVerdict(raw);
  const patterns = credentialPatterns(parsed);
  return { verdict: patterns.length > 0 ? withheld(patterns) : parsed, patterns };
}

if (import.meta.main) {
  const [inPath, outPath] = process.argv.slice(2);
  if (!inPath || !outPath) throw new Error("usage: agent-verdict.ts <verdict.json> <body.md>");
  let raw = "";
  try {
    raw = readFileSync(inPath, "utf8");
  } catch {
    console.log("::warning::No verdict file: the agent did not run or failed.");
  }
  const { verdict, patterns } = decide(raw);
  for (const name of patterns) {
    console.log(`::warning::Verdict withheld: matched credential pattern '${name}'`);
  }
  if (verdict === INVALID) console.log("::warning::The agent's verdict was missing or malformed.");
  writeFileSync(
    outPath,
    renderBody(verdict, {
      title: process.env.TITLE ?? "Agent",
      role: process.env.ROLE ?? "agent",
      sha: process.env.SHA ?? "",
    }),
  );
  const output = process.env.GITHUB_OUTPUT;
  if (output) appendFileSync(output, `verdict=${verdict.verdict}\n`);
  console.log(`Verdict: ${verdict.verdict}`);
}
