# Threat model

Status: **draft** (2026-12-10). Ian to review and adopt. The Security reviewer agent reads this file
(`.github/workflows/agents.yml`).

> AI-drafted from the Phase 1 audit (`docs/reviews/phase1-audit.md`). The finding IDs (C1, H2, …) refer to that
> report.

Update this file whenever a change adds an asset, a trust boundary, an external service, a secret or a workflow.

## What we are protecting

| Asset | Why it matters | Where it lives |
| --- | --- | --- |
| A1 Production app and data | Clanmates' game data is personal data (ADR-0003), and stats must be honest (constitution VI) | Worker `elixir-edge`, D1 `elixir-edge` |
| A2 Game API key `CR_API_KEY` | Supercell's API terms require it to be kept secret; a leak means revoking it and re-creating it | Wrangler secret (production only); Ian's laptop |
| A3 Cloudflare API tokens | Can deploy any Worker and edit any D1 database in the account, including production. That includes the preview token: Cloudflare can't scope a token to one Worker or database | GitHub environments `production` and `preview`, both usable only from `main` |
| A4 Access service tokens | Production token: reaches production. Preview token: reaches previews only, *if* Access is set up as below | `production` and `preview-e2e` environments |
| A5 `CLAUDE_CODE_OAUTH_TOKEN` | Runs Claude on Ian's subscription; also yields the Claude GitHub App's write token in `claude.yml` | Repository secret |
| A6 The `main` branch and the factory's gates | Whatever reaches `main` deploys to production; the gates are what make agent-written code trustworthy | GitHub ruleset, `.github/`, `factory/policy.yml` |
| A7 Fan-content compliance | Breaching Supercell's Fan Content Policy could end the project | Footer, name, manifest, domain |

## Who might attack, or make mistakes

| Actor | Capability | Motivation |
| --- | --- | --- |
| Internet stranger | Can reach the `workers.dev` hostnames, read the public repo and CI logs, open issues and comment, and open fork PRs (workflows need approval) | Data, free compute, tokens |
| Prompt-injection author | Writes text an agent will read: issue bodies, PR descriptions, code comments, game data such as player and clan names | Make an agent push code, approve a PR or leak a token |
| A mistaken or compromised agent | Pushes branches and opens PRs through the Claude GitHub App | Not malicious, but can be steered by the actor above |
| Compromised dependency or Action | Runs code during install, build, test or a workflow step | Steal CI secrets, tamper with builds |
| Clan member with Access | Signed in to the app | Curiosity; not trusted with admin powers (there are none yet) |
| Ian | Admin on everything | Not a threat, but tired or rushed merges are a risk; the gates exist for this |

## Trust boundaries and data flows

```
Browser ──HTTPS──▶ [Cloudflare Access] ──JWT──▶ Worker elixir-edge ──▶ D1, Queues, ASSETS
                    (edge, boundary B1)          (re-validates the JWT: B2)
                                                        │ cron and queue jobs only
                                                        ▼
                                                 RoyaleAPI proxy ──▶ Supercell API   (B3: third party sees A2)

GitHub PR (untrusted) ──▶ CI with no secrets (ci, preview build)
                      ──▶ agents.yml (A5)                                (B4: PR code next to a secret)
                      ──▶ preview-deploy upload (main's code; PR artifact as data; A3 preview)
                      ──▶ preview-deploy e2e (PR code; preview Access token only)
main ──▶ deploy.yml (A3 production) ──▶ Worker elixir-edge              (B5: the only path to production)
```

| Boundary | What crosses it | Control |
| --- | --- | --- |
| B1 Internet to Cloudflare Access | Every request | Access application with an email allow-list and one-time PIN; service-token policies for CI |
| B2 Access to the Worker | `Cf-Access-Jwt-Assertion` | `src/auth/access.ts` checks RS256, the team issuer, the AUD, `exp`, `iat` and `nbf` on **every** request, assets included (`run_worker_first`), and fails closed |
| B3 Worker to the game API | `CR_API_KEY`, game data | `ingest/client.ts` only, from jobs only; Zod on every response; tag normalisation; throttle and back off (M4: not yet global) |
| B4 PR code to CI | Code, artifacts, text | No secrets in jobs that run PR code; base-branch agent config; `workflow_run` split for previews; `pull_request_target` only in risk-tier (ADR-0005). Gaps: H1, H2 |
| B5 `main` to production | The merged commit | `deploy.yml` in the `production` environment (branch policy `main`); smoke test and rollback. Gap: **C1**, because the ruleset doesn't control what reaches `main` |
| B6 Preview to production | Nothing, by design | A separate Worker, D1, queues, Access application and AUD; fixtures mode with no key. The `preview` and `preview-e2e` environments accept only `main` (#24). Gaps: H3 residual (the preview token is account-wide, because previews share production's Cloudflare account), M2 (Access setup isn't checked) |

## Threats (STRIDE) and controls

| # | Threat | Boundary or asset | Controls in place | Gaps (audit ID) | Residual risk |
| --- | --- | --- | --- | --- | --- |
| T1 | **Spoofing:** reach the app without signing in | B1, B2, A1 | Access at the edge; Worker JWT check on every path; 20+ negative tests; the e2e 403 check | M2: Access config isn't in the repo | Low |
| T2 | **Spoofing:** forge a JWT (alg none, HS256 confusion, a rogue JWKS) | B2 | `algorithms: ["RS256"]`; issuer pinned to `*.cloudflareaccess.com`; the certs override works only when the request and the URL are both on localhost; tests for each | — | Low |
| T3 | **Spoofing:** use the preview service token on production | B6, A4 | A separate preview AUD; the production Worker checks its own AUD | M2: production's Access policy must not allow the preview token | Low, if verified |
| T4 | **Tampering:** push unreviewed code to `main` | B5, A6 | Gates exist, but are advisory | **C1**: no PR, checks or code-owner review required | **High** until fixed |
| T5 | **Tampering:** a malicious or impostor Action or dependency in CI | B4, B5 | SHA pins; image digests; lockfile; `minimumReleaseAge`; `allowBuilds`; `--ignore-scripts` in deploy; OSV gate | C2: a tag-object pin in `nightly.yml` (the genuine release; fixed and checked in CI by PR #26); M5: SHA pinning not enforced in settings; L2 | Low once PR #26 merges |
| T6 | **Elevation:** PR code runs next to a secret (poisoned pipeline) | B4, A5, A3 | Split workflows; base-branch agent config; no-secret CI | **H1** (#15); **H2** (`claude.yml`); **H3** residual: the preview token can reach production, but only `main`'s workflows can use it now that the environments are restricted (#24) | High until fixed |
| T7 | **Elevation:** prompt injection makes an agent push, approve or leak | A5, A6 | Reviewer agents are read-only, with a tool allowlist and a verdict schema; the verdict is sanitised and checked for credentials | H2: `claude.yml` has write access and no allowlist; C1 makes any push reach `main`; M5 and #16 let bot approvals count | Medium |
| T8 | **Information disclosure:** secrets in the repo, logs or artifacts | A2 to A5 | Gitleaks (pre-commit and CI); push protection; secrets in environments; `env`-only use; no ZAP or Gitleaks uploads (public repo); error types carry no headers | L3: ZAP puts the token on the command line; L9: the hook skips when Gitleaks is missing | Low |
| T9 | **Information disclosure:** personal data cached or leaked | A1 | `no-store` on the API; `private, no-cache` on pages; strict CSP; `Referrer-Policy: no-referrer`; synthetic fixtures and seed | Retention job for non-members (constitution XII) not built yet | Low now; revisit with ingestion |
| T10 | **Information disclosure:** a third party sees the API key | B3, A2 | Accepted in ADR-0002; the key is read-only and public-data only; rotate if exposed | — | Accepted |
| T11 | **Denial of service:** API rate limits, or free-tier exhaustion | B3, A1 | Throttle and 429 back-off; queues; constitution XI (an ADR above 50% of a limit) | M4: the throttle is per instance; no timeout | Medium once jobs exist |
| T12 | **Repudiation:** can't tell who or what changed production | B5 | Deploy messages carry the commit SHA; Actions logs; Worker observability | No alerting; C1 allows direct pushes without a PR record | Medium |
| T13 | **Tampering:** a PR's seed or migrations corrupt shared preview data | B6 | Seed guard (data only, synthetic tags); the preview DB only | L5 (#19): the guard can be bypassed; PR migrations are unrestricted on the preview DB | Low (preview only) |
| T14 | **Compliance:** trademark in name or domain, or a missing disclaimer | A7 | `fan-content.ts` gate in CI; e2e checks; footer in `Layout` | — | Low |

## Assumptions that need checking by hand

These live outside the repo. They are true only if someone checks them. Record the date and who checked.

1. Production's Access application covers `elixir-edge.<sub>.workers.dev`. Its policies allow Ian's email list and
   the **production** service token only.
2. A separate preview Access application covers `elixir-edge-preview.<sub>.workers.dev` and
   `*-elixir-edge-preview.<sub>.workers.dev`. It allows only the **preview** service token and Ian. Its AUD equals
   `env.preview.vars.ACCESS_AUD`.
3. Production's preview URLs are either disabled or covered by production's Access application.
4. The Cloudflare tokens in `production` and `preview` have the narrowest permissions Cloudflare allows. The preview
   token needs only Account · D1 · Edit and Account · Workers Scripts · Edit, for this account only (see
   `docs/architecture/README.md`). Both are account-wide for Workers and D1 (H3), which is why a separate preview
   account is recommended.
5. The Claude GitHub App is installed only on this repo, with the permissions it needs.
6. Ian's GitHub and Cloudflare accounts use hardware-key or app-based 2FA.
7. The GitHub environments `production`, `preview` and `preview-e2e` each allow deployments only from `main`
   (`gh api repos/ianomclean/elixir-edge/environments`). `preview` and `preview-e2e` were set on 2026-12-11 (#24).

## Open risks to fix (from the audit)

C1 ruleset · H1 (#15) · H2 `claude.yml` · H3 residual: preview shares production's Cloudflare account (#24) · M1 missing gates ·
M2 Access verification · M4 global rate limit. See `docs/reviews/phase1-audit.md` for the fixes.
