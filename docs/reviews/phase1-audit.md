# Phase 1 audit: security and quality

| | |
| --- | --- |
| Date | 2026-12-10 |
| Commit audited | `a713f95` (`main`) |
| Auditor | Claude Code (Opus 5.5), acting as an independent reviewer at Ian's request |
| Checked against | Constitution v1.0.0, `CLAUDE.md`, `factory/policy.yml`, `docs/Playbook.md` ("Gates on every PR"), ADR-0003, ADR-0005, OWASP ASVS 4.0 Level 2, OWASP Top 10 CI/CD Security Risks |
| Scope | Every file in the repository, the live GitHub settings (ruleset, environments, Actions policy, security features), recent workflow runs, and the open follow-up issues |

> AI-written report. Every finding below was checked against the code, the GitHub API or a workflow log, and the
> evidence is cited. It is still evidence for Ian to weigh, not a final judgement.

## Verdict

**Not yet safe to rely on. Fix the two critical findings before merging anything else, and stay at autonomy level L1.**

The app's own code is in good shape. The pipeline around it is not yet enforcing the controls it was designed to have.

## Summary in plain English

**What's good.**
- The sign-in check is solid. Every page, file and API call needs a valid Cloudflare Access token, and the app
  checks that token again itself. If anything is missing or misconfigured, it refuses entry. More than 20
  automated tests try to get past it in different ways, and all of them are refused.
- The security headers are strict.
- No secrets are in the code or the git history.
- Every test passes: types, lint, 79 API tests, 1 web test, 79 gate tests, 9 browser tests, and the fan-content
  and licence checks.
- Previews really are separate from production. They have their own database, their own Access application and
  no game API key.
- `@axe-core/playwright`, the dependency the PR review couldn't see, is fine. It is the official package from
  Deque, it has signed build provenance and no install scripts, and it is only used in tests.

**What's wrong.** The project's safety model is "agents can do the work, but machines and Ian control what reaches
production". Two of those controls aren't switched on, and one piece of unknown code has been running.

1. **The rules on `main` aren't enforced (critical).** The `main` branch only blocks deletion and force-pushes.
   Nothing requires a pull request, passing checks, or Ian's review as code owner. Every gate in this repo is
   therefore advisory. Anything that can push, including the Claude GitHub App, can push straight to `main`, and
   every push to `main` deploys to production. PR #11 was merged while one of its required agent reviews was
   failing, and nothing stopped it.
2. **The nightly job ran code that isn't from GitHub (critical).** `nightly.yml` pins the CodeQL upload Action to
   a commit that does not exist in GitHub's `codeql-action` repository. OpenSSF Scorecard's own server rejected
   it as an "imposter commit". It has run every night since 7 December, with permission to write security
   alerts and to request a GitHub identity token. I found no sign that it did anything harmful. Still, treat it as
   a possible incident.
3. **Three ways to steal a key or reach production through CI (high).**
   - The reviewer agents run code from the PR just before they receive the Claude token. This is already tracked
     as #15.
   - The general `@claude` workflow has none of the protections the reviewer agents have.
   - The preview environments aren't limited to `main`, and the preview Cloudflare token can also deploy
     production and read production's database.
4. **Several gates in the playbook don't exist yet (medium).** CodeQL, Dependabot alerts, the OpenAPI contract and
   per-PR mutation testing are missing.

## Findings

Severity follows the usual scale. **Critical:** exploitable now, or already happening, with production or
supply-chain impact. **High:** a realistic path to a secret or to production. **Medium:** a control that's
missing or weaker than documented. **Low:** worth fixing, with limited impact. **Info:** checked, and no action
needed beyond noting it.

### Critical and high

| ID | Severity | Where | What | Fix |
| --- | --- | --- | --- | --- |
| C1 (#21) | **Critical** | GitHub ruleset `main` (id 28768856); `.github/CODEOWNERS`; ADR-0004; Playbook "Gates on every PR" | The live ruleset has only two rules, `deletion` and `non_fast_forward`, with no bypass actors. It does not require a PR, status checks, approvals, code-owner review, signed commits or linear history. The CODEOWNERS header and ADR-0004 both assume "Require review from Code Owners" is on. All CI gates, the agent verdicts, the risk tier and the tier-3 rule ("Ian approves after reading the diff") are therefore advisory. A direct push to `main` (by Ian, a stolen token, or the Claude GitHub App, which `claude.yml` hands a write token) deploys to production through `deploy.yml`. Evidence: `gh api repos/ianomclean/elixir-edge/rulesets/28768856`. PR #11 merged with "Reviewer agent verdict" failing. OWASP CICD-SEC-1, ASVS V14.1. | Add to the ruleset: require a PR; 1 approval; review from Code Owners; dismiss stale approvals; approval of the most recent push; required status checks (CI's 6 jobs, both agent verdicts, `risk-tier`, and `preview / e2e + axe` once it runs); linear history; signed commits. No bypass actors. Turn off "Allow GitHub Actions to create and approve pull requests" (see #16). Record the result in `docs/architecture/`. |
| C2 (#22) | **Critical** | `.github/workflows/nightly.yml:101` (`scorecard` job) | `github/codeql-action/upload-sarif@e274593ecfcbcdc39c8f034978d84614cebcb71d # v4.39.5`. That SHA is not tag v4.39.5 (`915412ff23e8b7659517e607487dbeae018f2934`), not the release PR's head, and not reachable in `github/codeql-action`. The commits API returns 404 or 422 for it. The 2026-12-10 run log shows Scorecard's server rejecting the results: *"imposter commit: e274593… does not belong to github/codeql-action/upload-sarif"*. The runner nevertheless downloaded and ran it on every nightly run since PR #10 (2026-12-07 to 2026-12-10), with `security-events: write`, `id-token: write` and `actions: read`. Code of unknown origin has run in CI. I found no evidence of misuse: there are no dismissed code-scanning alerts, and no Actions cache entry was created during a nightly run. The job holds no repository or environment secrets. OWASP CICD-SEC-3 and CICD-SEC-8, ASVS V10.3, V14.2. | Now: disable the `scorecard` job, or the nightly workflow, until it is fixed. Re-pin to `915412ff…` after checking it with `gh api repos/github/codeql-action/commits/v4.39.5`. In repository settings, turn on "Require actions to be pinned to a full-length commit SHA" and restrict allowed actions to GitHub, verified creators and a named list. Add an impostor-commit check (for example `zizmor`) to CI. Delete the Actions caches as a precaution. Find out how PR #10 came to use this SHA, and check that no external service trusts this repo's OIDC tokens. |
| H1 (#15) | **High** | `.github/workflows/agents.yml:147-151, 256` | The `review` job runs `.github/scripts/agent-sandbox.ts` from the PR's merge commit, in the same job and just before `claude-code-action` receives `CLAUDE_CODE_OAUTH_TOKEN`. A same-repo PR that edits that script can therefore tamper with the runner before the token arrives, for example by modifying the downloaded action or the user-level Claude config. This happens when the PR is opened, before anyone reviews it, so routing the PR to tier 3 does not protect the token. The `post` job also runs the PR's `agent-verdict.ts` with `pull-requests: write`, so a PR can forge its own agent approval. OWASP CICD-SEC-4. | **Already tracked as #15** (no new issue). I rate it High rather than "minor", because tier routing protects the merge but not the token. Run both scripts from `base.sha`, as #15 describes. |
| H2 (#23) | **High** | `.github/workflows/claude.yml` (whole file) | The general `@claude` workflow is tier 3 but lacks every hardening the rest of `.github/` has. It runs on any issue, issue comment, PR review or review comment containing `@claude`. It passes `CLAUDE_CODE_OAUTH_TOKEN` and `id-token: write`, which the action exchanges for the Claude GitHub App's write token. On PR comments it works on the PR branch, so a PR's own `CLAUDE.md`, `.claude/settings.json` hooks or `.mcp.json` would load with those tokens. That is exactly what `agent-sandbox.ts` exists to prevent. Issue and PR text is untrusted input to the agent (prompt injection). The workflow also lacks: a `factory-stop` check (the playbook says the kill switch disables every agent trigger); top-level `permissions: {}` (Scorecard TokenPermissions alert); `persist-credentials: false`; a pinned runner (`ubuntu-latest`); timeouts and concurrency; and a tool allowlist. Because of C1, the App token can push to `main` and so reach production. OWASP CICD-SEC-4, CICD-SEC-2. | Either remove `claude.yml` until it's needed, or harden it to the `agents.yml` standard: `permissions: {}`; a job-level allowlist; only run when `author_association` is `OWNER`; never on fork PRs; restore base-branch agent config before the action runs; `persist-credentials: false`; `ubuntu-24.04`; `timeout-minutes`; a `factory-stop` check; `--allowedTools`. Fix C1 first, so that even a misused App token can't reach `main`. |
| H3 (#24) | **High** | GitHub environments `preview` and `preview-e2e`; `.github/workflows/preview-deploy.yml`; Playbook ("deploy token is scoped to one Worker") | Neither environment has a deployment-branch policy or reviewers (`branch_policy: null`, no protection rules), so a job on any branch that declares `environment: preview` gets the preview `CLOUDFLARE_API_TOKEN`. PR #11 states that this token "can still deploy production", because Cloudflare can't scope Workers or D1 edit rights to one Worker or database. A workflow added or edited on any same-repo branch can therefore deploy over production, or read and write production's D1 (clanmates' data), without merging anything. The playbook's claim that the deploy token is scoped to one Worker is not true today. OWASP CICD-SEC-5, CICD-SEC-6. | Restrict `preview` and `preview-e2e` to the `main` branch only. `workflow_run` jobs run in `main`'s context, so previews keep working. For real isolation, put the preview Worker and its D1 database in a **separate Cloudflare account** (free), with its own token. Correct the playbook sentence until then. |

### Medium

| ID | Severity | Where | What | Fix |
| --- | --- | --- | --- | --- |
| M1 | Medium | Playbook "Gates on every PR"; repo security settings | Gates the playbook lists that don't exist or don't bite. **CodeQL:** default setup is `not-configured` and no workflow runs it. **Dependabot alerts:** disabled (the API returns 403). **Contract:** there is no `apps/api/openapi.json`, so `oasdiff` always passes; constitution "OpenAPI 3.1 generated from Zod" isn't implemented. **Mutation:** nightly only, not on T2 PRs, and there are no stats modules yet, so it skips. **End to end:** no Gherkin scenarios yet, and the preview e2e has never run live. **Risk tier:** the `risk-tier` check always posts `success`, so it informs but never blocks. | Enable CodeQL default setup and Dependabot alerts (both free on public repos). Generate `openapi.json` from the Zod routes, so the contract gate is real before the first real endpoint. Run Stryker on PRs that touch tier-2 stats paths. Add the required checks once C1 is fixed. |
| M2 | Medium | Cloudflare Access configuration (outside the repo); `preview-deploy.yml:93-99` | Isolation depends on Access settings the repo can't check. **First:** production's Access application must not allow the preview service token. That token is readable by PR code in the `e2e` job by design. **Second:** Access must cover every preview hostname (`*-elixir-edge-preview…workers.dev`). The preview Worker runs PR code, which can drop its own JWT check, so for previews the edge is the only control. **Third:** production's own preview URLs (`workers.dev` `preview_urls`) are not explicitly configured. The production Worker still demands a token with production's AUD, so it fails closed. The AUD-count check only proves that two different strings exist (#20). | Write down, and verify once by hand, the Access applications, their hostnames and their policies. Note the result in the threat model. Set `preview_urls: false` for production in `wrangler.jsonc` unless it's needed. Consider checking the AUDs against the Access API with a read-only token (#20). |
| M3 | Medium | `docs/architecture/README.md` ("Preview Worker" table, Access row) | Security documentation contradicts the code. It says the preview uses the "Same team and AUD; the Access application also covers the preview hostnames". `wrangler.jsonc` (correctly) gives the preview its own AUD and Access application. Anyone setting up Access from the doc would merge the two applications, which is the one setup that breaks preview isolation. | Correct the row to say "same team, **separate** Access application and AUD; the preview-only service token is not allowed on production's application." (Tier 0. This PR leaves it for a separate change, because the brief was report and threat model only.) |
| M4 | Medium | `apps/api/src/ingest/client.ts:84-94`; constitution III | The rate limit lives inside one client object. Each Worker isolate, queue batch or cron run that calls `gameApiFromEnv` gets its own throttle, so concurrent jobs can together exceed 5 requests per second. The limit is not global. There are no jobs yet, so this is latent. There is also no request timeout, and a large `Retry-After` value sleeps for as long as it says. | Before ingestion lands: set queue consumer `max_concurrency: 1` and use one client per batch, or hold the throttle in a Durable Object. Add an `AbortSignal.timeout`, and cap `Retry-After` (for example at 60 seconds) before giving up and retrying through the queue. |
| M5 | Medium | GitHub Actions settings | `allowed_actions: all`, `sha_pinning_required: false` and `can_approve_pull_request_reviews: true`. The first two would have blocked C2. The third lets the agents' `github-actions` approvals count as real approvals (#16). | Restrict allowed actions, require SHA pinning, and turn off Actions approving PRs. These are settings, not code. |

### Low and info

| ID | Severity | Where | What | Fix |
| --- | --- | --- | --- | --- |
| L1 | Low | `apps/api/src/ingest/fixtures.ts:4-9` | Production source imports from `test/fixtures`. The playbook's architecture puts code in `src/` and tests in `test/`. The synthetic fixture data is also bundled into the **production** Worker, and production would serve it if `CR_API_MODE` were ever mis-set to `fixtures`. | Move preview fixtures to `src/ingest/fixtures/`, or bundle them only for `--env preview`. Have `gameApiFromEnv` refuse `fixtures` when a production marker (for example the production AUD) is present. |
| L2 | Low | `.github/workflows/preview-deploy.yml:73` | The `upload` job runs `pnpm install --frozen-lockfile` with lifecycle scripts, in the job that later holds the Cloudflare token. `deploy.yml` uses `--ignore-scripts` for this reason. `allowBuilds` limits scripts to esbuild, lefthook and workerd, so the exposure is small. | Add `--ignore-scripts`, matching `deploy.yml`. |
| L3 | Low | `.github/workflows/nightly.yml:56-69` | **ZAP job:** production's Access service token is placed on the `docker run` command line, where any process on the runner can see it. ZAP's replacer adds the token to *every* request ZAP makes, whatever the host. `PRODUCTION_URL` isn't checked to be https, as `deploy.yml` checks it. | Validate the URL like `deploy.yml`. Set the replacer's `url` field to the production host. Pass the values through an env file instead of arguments. |
| L4 | Low | `.github/workflows/preview-deploy.yml:27-29` | The workflow-level `cancel-in-progress: true` can cancel a run partway through migrating or seeding the shared preview database. | Tracked as **#20**. |
| L5 | Low | `apps/api/scripts/seed-guard.ts:11-34` | The splitter ignores `/* */` comments and double-quoted identifiers, so the "data only" seed guard can be bypassed. The impact is limited to the preview database, where PR migrations can already run any SQL. | Tracked as **#19**. |
| L6 | Low | `.github/scripts/agent-verdict.ts:72-76` | The credential filter covers only Anthropic and GitHub tokens, not Cloudflare tokens or JWTs. | Tracked as **#17**. |
| L7 | Low | `CLAUDE.md:3` | Tells agents to read `docs/playbook.md`. The file is `docs/Playbook.md`, and CI runners and agents use case-sensitive file systems. | Ian to fix (tier 3). |
| L8 | Low | `factory/policy.yml`; `.github/scripts/risk-tier.ts:53-57`; `.github/CODEOWNERS` | `e2e/access.spec.ts` tests the auth boundary but maps to the default tier 2. It isn't tier 3, and it isn't code-owned like `apps/api/test/auth/`. | Add `e2e/access.spec.ts` to tier 3 and to CODEOWNERS. |
| L9 | Low | `lefthook.yml:11-12`; `package.json` `deploy` script | The pre-commit Gitleaks hook silently skips when Gitleaks isn't installed. `pnpm deploy` lets a laptop deploy production without CI. | Make the hook fail, or warn loudly. Remove the `deploy` script, or make it refuse to run outside CI. |
| I1 | Info | `.github/workflows/risk-tier.yml:37-40` (`nosemgrep` for pull-request-target-code-checkout) | **Genuinely safe.** It checks out `base.sha` sparsely (`factory/policy.yml`, `.github/scripts`) with `persist-credentials: false`, and no step runs PR code. PR data comes only through the API and `env`. It meets all four ADR-0005 rules. Scorecard's critical DangerousWorkflow alert on this file is a false positive for the same reason. | Dismiss the Scorecard alert with this reasoning. Add the CI check ADR-0005 suggests, which rejects `pull_request_target` outside `risk-tier.yml`. |
| I2 | Info | `e2e/fixtures.ts:37`, `apps/web/vite.config.ts:11` (`nosemgrep` for react-insecure-request) | **Genuinely safe.** Both are plain-HTTP fetches to the local Access stand-in on `127.0.0.1:8788`. They are used only when `PREVIEW_URL` is unset (e2e) or by the Vite dev server, and never in the shipped bundle. | None. |
| I3 | Info | `.gitleaks.toml` (allowlist) | **Genuinely safe.** It allows only the `generic-api-key` rule, only in `wrangler.jsonc`, and only on lines that are exactly `"ACCESS_AUD": "<64 hex>"`. An AUD is a public identifier that every request carries in its JWT. | None. |
| I4 | Info | `.github/licences.json` (sharp-libvips LGPL exception); `pnpm-workspace.yaml` (`ws` override); `ci.yml` and `agents.yml` `continue-on-error` | **Safe.** The LGPL package is local dev tooling only. The override pins a fixed `ws`. Both `continue-on-error` steps fail closed downstream: `osv-gate.ts` fails without a report, and `agent-verdict.ts` turns a missing verdict into request-changes. | None. |
| I5 | Info | `package.json`, `pnpm-lock.yaml` (`@axe-core/playwright@4.14.1`) | Checked, since the PR review couldn't see it. It is published by Deque, with maintainers matching `axe-core`. It has npm SLSA provenance, MPL-2.0 (on the allowlist) and integrity hashes in the lockfile. Its only dependency is `axe-core@4.14.1` (also Deque, also with provenance), plus a `playwright-core` peer. Neither has install scripts. It is used only in `e2e/a11y.spec.ts`, as a dev dependency. The "Why this dependency" section is in PR #11. | None. |
| I6 | Info | `wrangler.jsonc:46-47`, `apps/api/test/seed.test.ts:9` | Ian's real player and clan tags are in a public repo. They are public game identifiers, and the seed guard needs them, but they link the repo to a game account. | Accept, or move them to Wrangler vars set outside the repo. |
| I7 | Info | `apps/api/src/health.ts:16-18` | The database-error path (503) has no test, so `health.ts` has 75% line coverage. Ingest has 100%. | Add a test with a failing `DB` binding. |
| I8 | Info | ADR-0002 | The RoyaleAPI proxy sees the game API key. This is an accepted, documented risk, and the key only reads public game data. | None. |

## Sign-in check and security headers

**Can any route be reached without a valid token? No.** I found no route that can.

- With `run_worker_first: true`, every request runs the Worker, including static assets and the SPA fallback.
  `wrangler.jsonc:11-16`
- `app.use(accessAuth())` is registered before any route. The 404 for `/api/*` and the `ASSETS` fallback both sit
  after it. `apps/api/src/index.ts:11-25`
- **What the token check verifies** (`apps/api/src/auth/access.ts`):
  - Only RS256 is accepted, using keys from `https://<team>/cdn-cgi/access/certs`.
  - `iss` must equal the team domain, and `aud` must contain `ACCESS_AUD`.
  - `exp` and `iat` are required, and `nbf` is enforced if present.
  - Tokens are capped at 16 KB.
  - If the config is missing or malformed, the check returns 403.
  - The certs-URL override is honoured only when both the request and the override are on localhost.
- Tests cover all of the following. Every one is refused (`apps/api/test/auth/access.test.ts`):
  - no token, an empty token, a malformed token, an alg-none token, a token from an unknown key or unknown kid;
  - the wrong audience, the wrong issuer, an expired token, a token with no `exp`, a token not yet valid;
  - HS256 algorithm confusion, and an oversized token;
  - misconfiguration;
  - a rogue certs URL in production.
- The local e2e test confirms the real Worker returns 403 on four paths without a token.

**Residual gaps.**
- The control is only as good as the Access applications in Cloudflare (M2).
- On previews, the Worker is PR code, so Cloudflare Access at the edge is the only control there.

**Headers** (`apps/api/src/security-headers.ts`). They apply to every response, rejections included:

| Header | Value |
| --- | --- |
| Content-Security-Policy | `default-src 'self'`; no inline code; `frame-ancestors 'none'`; `object-src 'none'`; `base-uri 'none'` |
| Strict-Transport-Security | 1 year, `includeSubDomains` |
| Other | `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, COOP and CORP `same-origin`, a restrictive `Permissions-Policy` |
| Cache-Control | API `no-store`; pages `private, no-cache`; 403 `no-store` |

This meets ASVS V14.4.

## Preview isolation

| Question | Answer | Evidence |
| --- | --- | --- |
| Can preview code reach production data? | **Not through its bindings.** The preview Worker binds only `elixir-edge-preview` D1 and its own queues. **Yes through the CI token, if misused**, because the preview Cloudflare token can edit production (H3). | `wrangler.jsonc:59-91`; PR #11 "Trade-offs" |
| Can preview code reach production keys? | **No `CR_API_KEY`:** the preview uses fixtures mode. The production Access service token is never passed to preview jobs. Preview `e2e` gets only the preview-only token. | `preview-deploy.yml:145-150`; `e2e/fixtures.ts` |
| Can preview code reach production's Access application? | **Only if the preview service token is also allowed on production's Access application.** That is a Cloudflare setting, not in the repo (M2). A JWT for the preview AUD is rejected by the production Worker, which checks its own AUD. | `access.ts:82-88`; `wrangler.jsonc:50, 89` |
| Is the PR's build treated as data? | **Yes.** It runs from `main`'s workflow and `main`'s `wrangler.jsonc`, with the PR number from GitHub's API. It refuses symlinks, and `main`'s seed guard runs on the seed. The bundle runs only on Cloudflare. | `preview-deploy.yml:53-122` |

## Workflow inventory

| Workflow | Trigger | Token permissions | Secrets or environment | Runs PR code? | Verdict |
| --- | --- | --- | --- | --- | --- |
| `ci.yml` | `pull_request`, push to `main` | `{}`; jobs read-only | None (`GITHUB_TOKEN` only) | Yes, with no secrets | OK |
| `agents.yml` | `pull_request` (same-repo, non-draft) | `{}`; review job read; post job `pull-requests: write` | `CLAUDE_CODE_OAUTH_TOKEN` | Yes: `agent-sandbox.ts`, `agent-verdict.ts` | **H1 (#15)** |
| `claude.yml` | Issue and PR comments, reviews, issues | No top-level block; job read + `id-token: write` (App write token) | `CLAUDE_CODE_OAUTH_TOKEN` | Yes, on PR comments (the PR branch and its agent config) | **H2** |
| `risk-tier.yml` | `pull_request_target`, `issues: labeled` | `{}`; compute read; apply and kill-switch write | None | No (base branch only) | OK (ADR-0005 holds) |
| `preview.yml` | `pull_request` (same-repo, non-draft) | `{}`; `contents: read` | None | Yes, with no secrets | OK |
| `preview-deploy.yml` | `workflow_run` (`main`'s copy) | `{}`; upload read; report `statuses` and `pull-requests: write` | `preview`: Cloudflare token. `preview-e2e`: preview Access token | upload: no (data only). e2e: yes (preview token only) | OK in design; **H3** (environment policy), L2, L4 |
| `deploy.yml` | Push to `main`, `workflow_dispatch` (`main` only) | `{}`; `contents: read` | `production` (branch policy `main`) | No (merged code) | OK, but see **C1** |
| `nightly.yml` | Schedule, `workflow_dispatch` | `{}`; scorecard `security-events: write` and `id-token: write` | `production` (ZAP) | No | **C2**, L3 |

**Action pinning.** I checked every `uses:` against its version tag with the GitHub API. 9 of 10 match. The tenth is
`codeql-action/upload-sarif`, which points at an impostor commit (C2). Container images (Semgrep, oasdiff, ZAP) are
pinned by digest. One runner is unpinned: `claude.yml` uses `ubuntu-latest`.

**OWASP Top 10 CI/CD.**

| Risk | Status |
| --- | --- |
| SEC-1 Insufficient flow control | **Fail** (C1) |
| SEC-2 Inadequate identity and access management | Partial: H2 |
| SEC-3 Dependency chain abuse | Partial. Lockfile, `minimumReleaseAge`, `allowBuilds` and OSV are good; C2 is not |
| SEC-4 Poisoned pipeline execution | Partial: H1, H2 |
| SEC-5 Insufficient pipeline-based access controls | Partial: H3 |
| SEC-6 Insufficient credential hygiene | Partial. Secrets are environment-scoped and never logged, but the preview token is as powerful as production's (H3); L3 |
| SEC-7 Insecure system configuration | Partial: M1, M5 |
| SEC-8 Ungoverned usage of third-party services | Partial: Claude App (H2), RoyaleAPI proxy (I8) |
| SEC-9 Improper artifact integrity validation | OK. The preview artifact is checked, and production builds from merged source |
| SEC-10 Insufficient logging and visibility | Partial. Worker observability is on, but there is no alerting yet |

## Secrets

- **Code and config:** none. `wrangler.jsonc` holds only public identifiers (D1 ids, Access AUDs, the team domain
  and game tags).
- **Git history:** I searched every commit, on all branches, for Anthropic, GitHub, AWS, JWT, private-key, Access
  service-token and Cloudflare-token patterns, and for `.env`, `.dev.vars` and `*.pem` files. Nothing was found.
- **GitHub:** the only repository secret is `CLAUDE_CODE_OAUTH_TOKEN`. Cloudflare and Access secrets are in
  environments. Secret scanning and push protection are on, and there are no open secret-scanning alerts.
- **Logs:**
  - The Worker logs only event names, reasons and paths, never tokens.
  - The game client's errors carry the status and path, never headers.
  - Workflows pass secrets through `env`, or a `umask 077` file in `deploy.yml`. The ZAP job is the exception (L3).
- **Two empty files:** `docs/.Rhistory` and `docs/adr/.Rhistory` are committed and harmless, but worth deleting
  and adding to `.gitignore`.

## Tests and structure

I ran every command locally on `a713f95` (Node 26, pnpm 12.26.0).

| Check | Command | Result |
| --- | --- | --- |
| Install | `pnpm install --frozen-lockfile` | Pass. The lockfile passes pnpm's supply-chain policy |
| Types | `pnpm typecheck` | Pass (0 errors) |
| Lint | `pnpm lint` (typescript-eslint strict-type-checked, Prettier) | Pass |
| API tests and coverage | `pnpm --filter @elixir-edge/api test:coverage` | **79 of 79 pass.** 98.6% lines overall; `src/ingest` 100%; `src/auth` 100% |
| Web tests | `pnpm --filter @elixir-edge/web test` | 1 of 1 pass |
| Gate tests | `pnpm test:gates` | **79 of 79 pass** |
| Build | `pnpm build` | Pass |
| Fan-content | `pnpm check:fan-content` | Pass |
| Licences | `pnpm check:licences` | Pass (642 packages) |
| End to end, with axe | `CI=1 pnpm e2e` (local `wrangler dev` and the Access stand-in) | **9 of 9 pass**, including both WCAG 2.2 AA checks and the Worker-403 check |
| Preview e2e | `preview-deploy.yml` | **Not run yet.** It has not triggered since PR #11 merged |
| Gitleaks, Semgrep, OSV | Not installed locally | Passed in CI on PR #11 |

**Architecture against the playbook.**
- `client.ts` is the only code that calls the game API. Nothing calls it from a request path yet.
- Responses are validated with Zod, and tags are normalised (uppercase, letter O to zero, `#` URL-encoded).
- Times are stored as UTC ISO strings.
- TypeScript is strict with no `any`.

**Departures from the playbook.**
- L1: production code depends on `test/`.
- M4: the rate limit is not global.
- M1: there is no OpenAPI generation, although the constitution's stack names it.

## Open follow-up issues from earlier reviews

| Issue | Title | Status | My assessment |
| --- | --- | --- | --- |
| #15 | Run base-branch `.github/scripts` in the agents and post jobs | Open, `ready`, `priority: high` | **Confirmed, rated High (H1).** Do it soon after C1 and C2. It is tier 3, so the `ready` label lets implementer agents pick it up; consider removing it |
| #16 | `github-actions[bot]` approvals must never count as the code-owner review | Open | **Confirmed, and worse than described.** No review is required at all today (C1), and Actions may approve PRs (M5). Close it together with C1 |
| #17 | Add AWS, Cloudflare and JWT patterns to `agent-verdict.ts` | Open | Confirmed, Low (L6) |
| #19 | seed-guard: handle `/* */` block comments | Open | Confirmed by reading, Low (L5). Rejecting `/*`, `"` and backticks is simplest |
| #20 | Strengthen the `ACCESS_AUD` check; stop cancelling mid-migration | Open | Confirmed, Low (L4), and part of M2 |

New issues: #21 (C1), #22 (C2), #23 (H2), #24 (H3). H1 is already covered by #15.

## Not covered

- The Cloudflare account itself. I could not see the Access applications and their policies, the API token
  scopes, Worker settings or the D1 contents.
- The Claude GitHub App's exact permissions on the repo.
- The GitHub account's own security (2FA, sessions).
- A live ZAP or preview run.
- Dynamic testing of the deployed production Worker.
