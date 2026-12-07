// Fan-content gate (ADR-0003, constitution I and II). Fails if the unofficiality notice is missing
// from the web source or the built app, or if a banned word from factory/policy.yml appears in the
// app name, page title, web manifest, package names, or the Worker's name and routes.
// Run after `pnpm build`: node .github/scripts/fan-content.ts
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

export const NOTICE =
  "This content is not affiliated with, endorsed, sponsored, or specifically approved by Supercell and Supercell is not responsible for it. For more information see Supercell's Fan Content Policy: www.supercell.com/fan-content-policy.";

/** Reads fan_content.banned_in_name_manifest_domain from policy.yml. Throws if absent. */
export function readBannedWords(policy: string): string[] {
  const match = /^\s*banned_in_name_manifest_domain:\s*\[([^\]]*)\]/m.exec(policy);
  const words = (match?.[1] ?? "")
    .split(",")
    .map((w) => w.trim().replace(/^["']|["']$/g, "").toLowerCase())
    .filter(Boolean);
  if (words.length === 0) {
    throw new Error("factory/policy.yml has no fan_content.banned_in_name_manifest_domain list");
  }
  return words;
}

/** JSON with comments and trailing commas, as wrangler.jsonc allows. */
export function parseJsonc(text: string): unknown {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (ch === '"') {
      const start = i;
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === "\\") i++;
      out += text.slice(start, i + 1);
    } else if (ch === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (ch === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2);
      if (i === -1) throw new Error("unterminated comment");
      i++;
    } else {
      out += ch;
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

function filesUnder(dir: string, keep: (path: string) => boolean): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
    .filter(keep);
}

const titleOf = (html: string) => /<title>([^<]*)<\/title>/i.exec(html)?.[1] ?? "";
const readIf = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : null);

/** Returns a list of problems; empty means the repo passes. */
export function checkFanContent(root: string): string[] {
  const problems: string[] = [];
  const banned = readBannedWords(readFileSync(join(root, "factory/policy.yml"), "utf8"));
  const scan = (where: string, text: string) => {
    const lower = text.toLowerCase();
    for (const word of banned) {
      if (lower.includes(word)) problems.push(`Banned word "${word}" in ${where}: ${text}`);
    }
  };

  // 1. The notice, word for word, in the web source (not tests) and in the shipped bundle.
  const source = filesUnder(
    join(root, "apps/web/src"),
    (p) => /\.(tsx?|jsx?)$/.test(p) && !/\.(test|spec)\./.test(p),
  );
  if (!source.some((p) => readFileSync(p, "utf8").includes(NOTICE))) {
    problems.push("The fan-content notice is missing from the web source (apps/web/src).");
  }
  const dist = join(root, "apps/web/dist");
  const manifestText = readIf(join(dist, "manifest.webmanifest"));
  const builtHtml = readIf(join(dist, "index.html"));
  if (manifestText === null || builtHtml === null) {
    problems.push("The web build is missing: run `pnpm build` before this check.");
  } else {
    const bundles = filesUnder(join(dist, "assets"), (p) => p.endsWith(".js"));
    if (!bundles.some((p) => readFileSync(p, "utf8").includes(NOTICE))) {
      problems.push("The fan-content notice is missing from the web build (apps/web/dist).");
    }
    // 2. Banned words in the web manifest and the built page title.
    scan("the web manifest", manifestText);
    scan("the built page title", titleOf(builtHtml));
  }

  // 3. Banned words in the source page title and every package name.
  const html = readIf(join(root, "apps/web/index.html"));
  if (html !== null) scan("the page title (apps/web/index.html)", titleOf(html));
  const packages = [
    join(root, "package.json"),
    ...(existsSync(join(root, "apps"))
      ? readdirSync(join(root, "apps")).map((app) => join(root, "apps", app, "package.json"))
      : []),
  ];
  for (const path of packages.filter(existsSync)) {
    const { name } = JSON.parse(readFileSync(path, "utf8")) as { name?: string };
    if (name) scan(`the package name in ${relative(root, path)}`, name);
  }

  // 4. Banned words in the Worker's name, routes and custom domains (the app's domain).
  const wrangler = parseJsonc(readFileSync(join(root, "wrangler.jsonc"), "utf8")) as {
    name?: string;
    route?: unknown;
    routes?: unknown;
  };
  if (wrangler.name) scan("the Worker name in wrangler.jsonc", wrangler.name);
  for (const field of ["route", "routes"] as const) {
    if (wrangler[field] !== undefined) {
      scan(`the ${field} in wrangler.jsonc`, JSON.stringify(wrangler[field]));
    }
  }

  return problems;
}

if (import.meta.main) {
  const problems = checkFanContent(process.cwd());
  if (problems.length > 0) {
    for (const p of problems) console.error(`::error::${p}`);
    process.exit(1);
  }
  console.log("Fan-content check passed: notice present, no banned words.");
}
