// Action pin gate (impostor-commit check). Every `uses:` in .github/workflows must be pinned to a
// full commit SHA with its version in a comment (`@<sha> # v1.2.3`), and that SHA must be exactly
// the commit the upstream repository's own release tag points to. This rejects:
//   - a commit from a fork, which GitHub serves under the upstream name (an "impostor commit");
//   - the SHA of an annotated tag object, which works but isn't a commit (issue #22);
//   - a version comment that doesn't match the pinned code.
// Container images (`image:`, `docker://`) must be pinned by digest.
//
// Usage (CI): GITHUB_TOKEN=... node .github/scripts/action-pins.ts
//   Reads .github/workflows/*.yml|yaml from the current directory and calls the GitHub REST API.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface ActionPin {
  file: string;
  line: number;
  owner: string;
  repo: string;
  /** Sub-path inside the repository, e.g. "upload-sarif"; empty for the root action. */
  path: string;
  ref: string;
  /** The version in the trailing comment, e.g. "v4.39.5". */
  comment?: string;
}

/** What a tag ref resolves to: the commit at the end, and any tag objects on the way. */
export interface PeeledTag {
  commit: string;
  tagObjects: string[];
}

export interface TagApi {
  /** Null if the repository has no tag of that name. */
  peelTag(owner: string, repo: string, tag: string): Promise<PeeledTag | null>;
}

const FULL_SHA = /^[0-9a-f]{40}$/;
const DIGEST = /@sha256:[0-9a-f]{64}$/;
const USES = /^\s*(?:-\s+)?uses:\s*["']?([^\s"'#]+)["']?\s*(?:#\s*(\S+))?/;
const IMAGE = /^\s*(?:-\s+)?image:\s*["']?([^\s"'#]+)["']?/;

/** Pins in one workflow file, plus problems that need no API call. */
export function parseWorkflow(
  file: string,
  text: string,
): { actions: ActionPin[]; problems: string[] } {
  const actions: ActionPin[] = [];
  const problems: string[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    const where = `${file}:${String(line)}`;
    const image = IMAGE.exec(raw)?.[1];
    if (image !== undefined) {
      if (!DIGEST.test(image)) problems.push(`${where}: image ${image} is not pinned by digest.`);
      return;
    }
    const match = USES.exec(raw);
    const target = match?.[1];
    if (target === undefined || target.startsWith("./")) return;
    if (target.startsWith("docker://")) {
      if (!DIGEST.test(target)) problems.push(`${where}: ${target} is not pinned by digest.`);
      return;
    }
    const at = target.lastIndexOf("@");
    const name = at === -1 ? target : target.slice(0, at);
    const ref = at === -1 ? "" : target.slice(at + 1);
    const [owner = "", repo = "", ...rest] = name.split("/");
    if (!FULL_SHA.test(ref) || !owner || !repo) {
      problems.push(`${where}: ${target} is not pinned to a full commit SHA.`);
      return;
    }
    const comment = match?.[2];
    if (comment === undefined) {
      problems.push(`${where}: ${target} has no version comment (\`# vX.Y.Z\`).`);
      return;
    }
    actions.push({ file, line, owner, repo, path: rest.join("/"), ref, comment });
  });
  return { actions, problems };
}

/** Checks each pin against the commit of the release tag named in its comment. */
export async function checkActionPins(pins: ActionPin[], api: TagApi): Promise<string[]> {
  const lookups = new Map<string, Promise<PeeledTag | null>>();
  const problems: string[] = [];
  for (const pin of pins) {
    const repo = `${pin.owner}/${pin.repo}`;
    const tag = pin.comment ?? "";
    const key = `${repo}@${tag}`;
    let lookup = lookups.get(key);
    if (!lookup) {
      lookup = api.peelTag(pin.owner, pin.repo, tag);
      lookups.set(key, lookup);
    }
    const where = `${pin.file}:${String(pin.line)}`;
    const action = `${repo}${pin.path ? `/${pin.path}` : ""}@${pin.ref}`;
    let peeled: PeeledTag | null;
    try {
      peeled = await lookup;
    } catch (err) {
      problems.push(`${where}: ${action} could not be checked: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    if (peeled === null) {
      problems.push(`${where}: ${action}: there is no tag ${tag} in ${repo}.`);
    } else if (peeled.tagObjects.includes(pin.ref)) {
      problems.push(
        `${where}: ${action} is the annotated tag object for ${tag}, not a commit. Pin the commit instead: ${peeled.commit}`,
      );
    } else if (peeled.commit !== pin.ref) {
      problems.push(
        `${where}: ${action} is not the commit of ${repo} tag ${tag} (${peeled.commit}). It may be a fork (impostor) commit, or the comment is wrong.`,
      );
    }
  }
  return problems;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** The `object` of a git ref or tag response, validated. */
function gitObject(body: unknown): { type: string; sha: string } {
  const object = isRecord(body) ? body.object : undefined;
  if (!isRecord(object) || typeof object.type !== "string" || typeof object.sha !== "string") {
    throw new Error("unexpected GitHub API response");
  }
  return { type: object.type, sha: object.sha };
}

/** The real API: follows refs/tags/<tag> through any tag objects to the commit. */
export function githubTagApi(token: string | undefined): TagApi {
  const get = async (path: string): Promise<unknown> => {
    const res = await fetch(`https://api.github.com${path}`, {
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${String(res.status)} for ${path}`);
    return res.json();
  };
  return {
    async peelTag(owner, repo, tag) {
      const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git`;
      const refPath = tag.split("/").map(encodeURIComponent).join("/");
      const ref = await get(`${base}/ref/tags/${refPath}`);
      if (ref === null) return null;
      let object = gitObject(ref);
      const tagObjects: string[] = [];
      for (let depth = 0; object.type === "tag"; depth++) {
        if (depth >= 5) throw new Error(`tag ${tag} nests too deeply`);
        tagObjects.push(object.sha);
        object = gitObject(await get(`${base}/tags/${object.sha}`));
      }
      if (object.type !== "commit") throw new Error(`tag ${tag} points to a ${object.type}`);
      return { commit: object.sha, tagObjects };
    },
  };
}

if (import.meta.main) {
  const dir = ".github/workflows";
  const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).sort();
  const pins: ActionPin[] = [];
  const problems: string[] = [];
  for (const f of files) {
    const parsed = parseWorkflow(join(dir, f), readFileSync(join(dir, f), "utf8"));
    pins.push(...parsed.actions);
    problems.push(...parsed.problems);
  }
  const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
  problems.push(...(await checkActionPins(pins, githubTagApi(token))));
  if (problems.length > 0) {
    for (const p of problems) console.error(`::error::${p}`);
    process.exit(1);
  }
  const unique = new Set(pins.map((p) => `${p.owner}/${p.repo}@${p.ref}`)).size;
  console.log(
    `Action pins passed: ${String(pins.length)} uses of ${String(unique)} pinned commits, each the commit of its upstream release tag.`,
  );
}
