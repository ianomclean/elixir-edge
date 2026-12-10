// Guard for the preview Worker's seed SQL. The seed comes from the PR and runs only against the
// preview D1 database, but it must still be plain data with synthetic tags: only INSERT
// (OR REPLACE / OR IGNORE) and DELETE FROM statements, every player or clan tag found in the
// recorded fixtures, and never a production tag. Pure functions; check-seed.ts is the CLI.

const ALLOWED = /^(INSERT(\s+OR\s+(REPLACE|IGNORE))?\s+INTO|DELETE\s+FROM)\s/i;
const TAG = /(?:#|%23)([0-9A-Za-z]{3,})/g;
const TAG_BODY = /^[0289PYLQGRJCUV]+$/;

/** Splits SQL into statements, ignoring `--` comments and semicolons inside '...' strings. */
export function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  for (let i = 0; i < sql.length; i++) {
    const ch = sql.charAt(i);
    if (ch === "'") {
      const end = sql.indexOf("'", i + 1);
      const stop = end === -1 ? sql.length : end;
      current += sql.slice(i, stop + 1);
      i = stop;
    } else if (ch === "-" && sql.charAt(i + 1) === "-") {
      const end = sql.indexOf("\n", i);
      i = end === -1 ? sql.length : end;
      current += "\n";
    } else if (ch === ";") {
      statements.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  statements.push(current.trim());
  return statements.filter(Boolean);
}

const normalise = (body: string) => `#${body.toUpperCase().replaceAll("O", "0")}`;

/** Returns problems; an empty list means the seed may be applied to the preview database. */
export function checkSeed(sql: string, fixtureTexts: string[], productionTags: string[]): string[] {
  const problems: string[] = [];
  const statements = splitStatements(sql);
  if (statements.length === 0) problems.push("The seed has no statements.");
  statements.forEach((statement, i) => {
    if (!ALLOWED.test(statement)) {
      problems.push(
        `Statement ${String(i + 1)}: only INSERT, INSERT OR REPLACE/IGNORE and DELETE FROM are allowed in a seed (schema changes belong in migrations): ${statement.slice(0, 80)}`,
      );
    }
  });

  const known = fixtureTexts.join("\n").toUpperCase();
  const production = new Set(productionTags.map((t) => normalise(t.replace(/^#/, ""))));
  const seen = new Set<string>();
  for (const match of sql.matchAll(TAG)) {
    const tag = normalise(match[1] ?? "");
    if (!TAG_BODY.test(tag.slice(1)) || seen.has(tag)) continue;
    seen.add(tag);
    if (production.has(tag)) problems.push(`${tag} is a production tag; seeds must be synthetic.`);
    else if (!known.includes(tag)) {
      problems.push(`${tag} is not in the fixtures, so it may be a real player or clan.`);
    }
  }
  return problems;
}
