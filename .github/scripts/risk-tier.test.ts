import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  autoMergeAllowed,
  codePathForTest,
  computeTier,
  globToRegExp,
  type Policy,
} from "./risk-tier.ts";

// The real policy's tiers, as yq turns factory/policy.yml into JSON.
const policy: Policy = {
  autonomy_level: 1,
  tiers: {
    "3": [
      ".github/**",
      "factory/**",
      "CLAUDE.md",
      "AGENTS.md",
      ".specify/memory/**",
      "apps/api/src/auth/**",
      "wrangler.jsonc",
      "renovate.json",
    ],
    "2": [
      "apps/api/src/ingest/**",
      "apps/api/src/battles/**",
      "apps/api/src/deck-doctor/**",
      "apps/api/migrations/**",
      "package.json",
      "**/package.json",
      "pnpm-lock.yaml",
      "specs/**",
      "docs/adr/**",
    ],
    "1": [
      "apps/web/**",
      "apps/api/src/clan/**",
      "apps/api/src/rankings/**",
      "apps/api/src/meta-news/**",
      "apps/api/src/fun/**",
    ],
    "0": ["docs/**"],
  },
  default_tier: 2,
  auto_merge_max_tier: { "1": -1, "2": 0, "3": 1, "4": 1 },
  exceptions: { renovate_patch_as_tier0: true },
  kill_switch_label: "factory-stop",
};

describe("globToRegExp", () => {
  const cases: [string, string, boolean][] = [
    ["docs/**", "docs/a/b.md", true],
    ["docs/**", "docsx/a.md", false],
    ["**/package.json", "package.json", true],
    ["**/package.json", "apps/api/package.json", true],
    ["**/package.json", "apps/api/package.json.bak", false],
    ["CLAUDE.md", "CLAUDE.md", true],
    ["CLAUDE.md", "docs/CLAUDE.md", false],
    [".github/**", ".github/workflows/ci.yml", true],
    ["apps/*/x.ts", "apps/api/x.ts", true],
    ["apps/*/x.ts", "apps/api/src/x.ts", false],
  ];
  for (const [glob, path, expected] of cases) {
    it(`${glob} ${expected ? "matches" : "does not match"} ${path}`, () => {
      assert.equal(globToRegExp(glob).test(path), expected);
    });
  }
});

describe("codePathForTest", () => {
  it("maps apps/<app>/test/** to apps/<app>/src/**", () => {
    assert.equal(codePathForTest("apps/api/test/auth/access.test.ts"), "apps/api/src/auth/access.ts");
  });
  it("maps a colocated test to its module", () => {
    assert.equal(
      codePathForTest("apps/web/src/components/Footer.test.tsx"),
      "apps/web/src/components/Footer.tsx",
    );
  });
  it("returns null for code that is not a test", () => {
    assert.equal(codePathForTest("apps/api/src/index.ts"), null);
  });
});

describe("computeTier", () => {
  const tierOf = (files: string[], renovatePatch = false) =>
    computeTier(files, policy, { renovatePatch }).tier;

  it("gives docs tier 0, but ADRs tier 2", () => {
    assert.equal(tierOf(["docs/product/vision.md"]), 0);
    assert.equal(tierOf(["docs/adr/0005-x.md"]), 2);
  });

  it("uses the highest tier of any changed file", () => {
    assert.equal(tierOf(["docs/a.md", "apps/web/src/App.tsx"]), 1);
    assert.equal(tierOf(["docs/a.md", "apps/web/src/App.tsx", "wrangler.jsonc"]), 3);
  });

  it("gives unlisted paths the default tier", () => {
    assert.equal(tierOf(["apps/api/src/index.ts"]), 2);
  });

  it("makes tests inherit their code's tier, up or down", () => {
    assert.equal(tierOf(["apps/api/test/auth/access.test.ts"]), 3);
    assert.equal(tierOf(["apps/web/src/components/Footer.test.tsx"]), 1);
    assert.equal(tierOf(["apps/api/test/clan/members.test.ts"]), 1);
  });

  it("counts a test-only change to an auth test as tier 3, not the test folder's default", () => {
    const result = computeTier(["apps/api/test/auth/access.test.ts"], policy, {
      renovatePatch: false,
    });
    assert.deepEqual(result.files, [
      { path: "apps/api/test/auth/access.test.ts", tier: 3, via: "apps/api/src/auth/access.ts" },
    ]);
  });

  it("treats a Renovate patch to package files as tier 0", () => {
    assert.equal(tierOf(["pnpm-lock.yaml", "apps/api/package.json"], true), 0);
  });

  it("does not extend the Renovate exception to other files", () => {
    assert.equal(tierOf(["pnpm-lock.yaml", ".github/workflows/ci.yml"], true), 3);
    assert.equal(tierOf(["pnpm-lock.yaml", "apps/api/src/index.ts"], true), 2);
  });

  it("does not apply the Renovate exception when the policy turns it off", () => {
    const off = { ...policy, exceptions: { renovate_patch_as_tier0: false } };
    assert.equal(computeTier(["pnpm-lock.yaml"], off, { renovatePatch: true }).tier, 2);
  });

  it("uses the default tier for a PR with no files, never a lower one", () => {
    assert.equal(tierOf([]), 2);
  });
});

describe("autoMergeAllowed", () => {
  const at = (level: number) => ({ ...policy, autonomy_level: level });
  const open = { killSwitch: false, draft: false };

  it("allows nothing at L1", () => {
    assert.equal(autoMergeAllowed(0, at(1), open), false);
  });
  it("allows tier 0 but not tier 1 at L2", () => {
    assert.equal(autoMergeAllowed(0, at(2), open), true);
    assert.equal(autoMergeAllowed(1, at(2), open), false);
  });
  it("allows tiers 0 and 1 at L3, never 2 or 3", () => {
    assert.equal(autoMergeAllowed(1, at(3), open), true);
    assert.equal(autoMergeAllowed(2, at(3), open), false);
    assert.equal(autoMergeAllowed(3, at(4), open), false);
  });
  it("allows nothing when the kill switch is on", () => {
    assert.equal(autoMergeAllowed(0, at(3), { killSwitch: true, draft: false }), false);
  });
  it("allows nothing for a draft", () => {
    assert.equal(autoMergeAllowed(0, at(3), { killSwitch: false, draft: true }), false);
  });
  it("allows nothing for an autonomy level missing from the policy", () => {
    assert.equal(autoMergeAllowed(0, at(9), open), false);
  });
});

describe("the real factory/policy.yml", () => {
  it("still lists the tiers this test assumes", () => {
    const text = readFileSync(new URL("../../factory/policy.yml", import.meta.url), "utf8");
    for (const glob of Object.values(policy.tiers).flat()) {
      assert.ok(text.includes(`"${glob}"`), `${glob} is no longer in factory/policy.yml`);
    }
  });
});
