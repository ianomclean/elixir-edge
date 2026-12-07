# 0005: Allow `pull_request_target` for risk-tier only

Status: accepted
Date: 2026-12-07
Deciders: Ian McLean

## Context and problem

The risk-tier workflow (`.github/workflows/risk-tier.yml`) gives every PR a tier, using `factory/policy.yml`. It posts
the tier as the `risk-tier` check and a `tier:N` label, and turns auto-merge on or off. To do that it needs a token
that can write checks, labels and auto-merge (`checks`, `issues`, `pull-requests` and `contents: write`).

A PR must not be able to lower its own tier. So the policy file and the tier script have to come from the base branch,
never from the PR.

- **`pull_request`** can't do this. It runs the PR's own copy of the workflow, with a read-only token. A PR that edits
  `risk-tier.yml` would change how its own tier is worked out.
- **`pull_request_target`** can. It runs the base branch's copy of the workflow with a write-capable token, and is
  triggered by PR events, so the tier appears as soon as a PR is opened or updated.

GitHub now blocks `pull_request_target` by default on public repositories, and this repository is public (ADR-0004).
From 2026-12-07 every risk-tier run ended in `startup_failure` before any job started. The run's annotation said:
"GitHub restricts `pull_request_target` on public repositories by default. To allow the event trigger, configure an
Actions policy." Until the policy allowed it, no PR got a tier, and the `factory-stop` kill switch in the same file did
not run either.

## Options considered

| Option | Keeps "a PR cannot change its own tier" | Tier appears | Repo default |
| --- | --- | --- | --- |
| Allow `pull_request_target` for this repo | Yes: base branch's workflow, script and policy | When the PR opens or updates | Relaxed (narrowest policy) |
| Re-trigger risk-tier with `workflow_run` after CI | Yes: `workflow_run` runs the default branch's copy | Only after CI finishes | Kept |
| `pull_request` only | No: the PR's copy of the workflow runs | When the PR opens or updates | Kept |

`workflow_run` was rejected:

- The tier and the auto-merge decision would wait for CI, and wouldn't appear at all if CI never ran (as during the
  2026-12-07 Actions stall).
- The run would have to find the PR from the triggering run's `head_sha`, a known source of mistakes with PRs from
  forks and with branches that have more than one PR.
- The kill switch and the `labeled` and `unlabeled` triggers would need separate wiring.
- The workflow already follows GitHub's guidance for `pull_request_target`, so the extra complexity buys little.

`pull_request` alone fails the main requirement.

## Decision

Allow `pull_request_target` in the repository's Actions settings, using the narrowest policy option, so that
risk-tier runs. Workflows on PRs from forks need approval before they run.

risk-tier is safe under `pull_request_target` because of these rules, which must stay true:

1. **Base branch only.** The only checkout is `ref: ${{ github.event.pull_request.base.sha }}`, sparse to
   `factory/policy.yml` and `.github/scripts`, with `persist-credentials: false`. The PR's head or merge commit is
   never checked out.
2. **No PR code runs.** No step installs, builds, tests or runs anything from the PR, and no tool reads config from the
   PR's tree. The only script that runs is the base branch's `.github/scripts/risk-tier.ts`.
3. **PR data via the API only.** The changed files, commits, labels and author are read through the GitHub API
   (`gh api`, `gh pr view`). PR-controlled values reach scripts only through `env`, never inlined with `${{ }}` in a
   `run:` block, so they can't inject commands.
4. **Least privilege.** The workflow sets `permissions: {}`. Only the `apply` and `kill-switch` jobs get write scopes,
   and only those listed above. `compute`, the only job that handles PR data, is read-only.

**No other workflow may use `pull_request_target`, or change risk-tier to break rules 1–4, without a new ADR that
supersedes or amends this one.** Any such change is to `.github/` (tier 3), so Ian approves it after reading the diff.
Reviewers, human and agent, treat a new `pull_request_target` trigger without such an ADR as a blocker.

## Consequences

Good:

- risk-tier and the kill switch run again.
- Tiers appear straight away, from a policy and script the PR can't change.
- The exception is limited to one workflow, with written rules.
- Workflows on PRs from forks still need approval.

Bad:

- The repository no longer has GitHub's default protection against `pull_request_target`. A future workflow that uses
  it carelessly (checking out the PR's head and running it with a write token) would be exploitable. Only review
  stops that today.

Revisit if:

- GitHub offers a policy that allows `pull_request_target` for named workflows only.
- risk-tier ever needs to read the PR's files themselves rather than their names, or to run any of the PR's code.
- A CI check that rejects `pull_request_target` outside `risk-tier.yml` becomes worth adding, to back this rule with
  more than review.
