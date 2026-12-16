# Elixir Edge Constitution

A private, read-only companion app for one Clash Royale player and their clan, built by agents
under enforced automated controls.

## Core Principles

### I. Non-Commercial Fan Content
No fees, purchases, paid features or ads; the Supercell unofficiality notice on every page.

### II. No Trademarks in Branding
No Supercell or Clash Royale trademarks in the app's name, logo, manifest or domain.

### III. Single, Rate-Limited API Client
All game API calls go through one client module, from background jobs only, under
5 requests/second with backoff.

### IV. Validate Before Storing
Every API response is validated with Zod before it is stored in any table the app reads. One exception: a response that fails validation may be kept unparsed, up to 1 MB, in a separate quarantine for at most 30 days. Only two things may read it: the replay job, which validates it again before storing anything; and the project owner, to make a test fixture with all player names and tags replaced. It is never shown in the app, sent to error tracking, or given to an agent with names or tags intact.

### V. Battles Stored Once
Battles are stored once each (de-duplicated by battle time and both player tags); raw JSON is
kept 30 days for replay.

### VI. Honest Statistics
Every statistic shows its sample size and respects the minimum samples in the spec.

### VII. Explainable Advice, Labelled AI
Deck advice is rule-based and explainable; AI-written text is labelled and never presented as
fact.

### VIII. No Secrets, Synthetic Fixtures
No secrets in code, tests, logs, issues or CI. Tests use recorded fixtures with synthetic names
and tags.

### IX. Only the Owner Approves Tier-3 Changes
Agents may draft changes to files classified as tier 3 in factory/policy.yml only when the owner
asks directly in a session prompt. Only the owner approves and merges them; agent approvals never
count.

### X. Authenticated, Fail Closed
Every request is authenticated by Cloudflare Access and re-validated in the API (fail closed).

### XI. Free-Tier First
Any change that risks exceeding 50% of a Cloudflare daily limit needs an ADR.

### XII. Data Retention for Non-Members
Non-members' data is deleted 90 days after they leave the clan.

## Stack

TypeScript strict end to end · React + Vite SPA, Tailwind, shadcn/ui, ECharts, installable PWA ·
Hono + Zod on Cloudflare Workers, OpenAPI 3.1 generated from Zod · D1 + Drizzle with plain SQL
migrations · Cron Triggers + Queues · Workers AI (v2) · Cloudflare Access (email one-time PIN) ·
Vitest (workerd), Playwright, Stryker · pnpm with minimumReleaseAge.

## Quality Bars

- Line coverage >= 80% on ingest and deck-doctor; mutation score >= 70% on stats modules.
- Today screen loads in under 2 seconds on a mid-range phone.
- WCAG 2.2 AA.
- Zero high/critical findings from CodeQL, Semgrep, OSV-Scanner or ZAP baseline.

## Governance

- Ian owns this constitution, CLAUDE.md and factory/policy.yml (tier 3).
- Changes are proposed by PR with a reason and measured by the agent eval set before adoption.

**Version**: 1.2.0 | **Ratified**: 2026-12-05 | **Last Amended**: 2026-12-16
