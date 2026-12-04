# 0004: Public repository, secrets never committed

Status: accepted
Date: 2026-12-04
Deciders: Ian McLean

## Context and problem

The factory relies on enforced controls: a protected `main` branch, required status checks and CODEOWNERS.
On GitHub's free plan these are enforced only on public repositories. The budget is £0.

## Options considered

| Option | Cost | Enforced rules |
| --- | --- | --- |
| Public GitHub repo | £0 | Yes; also free CodeQL, push protection, unlimited standard Actions minutes |
| Private repo, GitHub Free | £0 | No (rules configurable but not enforced) |
| Private repo, GitHub Pro | About $4/month | Yes |

## Decision

Public GitHub repository containing code, docs and test fixtures only.

1. The API key lives only in Wrangler secrets (production) and `~/.elixir-edge/env.sh` (your laptop). Never in the repo,
   issues, PRs, CI logs or artifacts.
2. Test fixtures are recorded public game responses with player names and tags replaced by synthetic ones.
3. Gitleaks runs pre-commit and in CI; GitHub push protection is on.
4. Security never relies on the code being secret: Cloudflare Access and per-request JWT validation are the controls.

## Consequences

Good: £0; enforced gates; doubles as a portfolio piece.

Bad: code and CI logs are public.

Revisit if: privacy is preferred and the budget allows GitHub Pro (a settings change).
