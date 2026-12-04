# Constitution draft (give this to /speckit.constitution in Phase 1)

## Purpose
A private, read-only companion app for one Clash Royale player and their clan, built by agents under enforced automated controls.

## Non-negotiables
1. Non-commercial fan content: no fees, purchases, paid features or ads; the Supercell unofficiality notice on every page.
2. No Supercell or Clash Royale trademarks in the app's name, logo, manifest or domain.
3. All game API calls go through one client module, from background jobs only, under 5 requests/second with backoff.
4. Every API response is validated with Zod before it is stored.
5. Battles are stored once each (de-duplicated by battle time and both player tags); raw JSON is kept 30 days for replay.
6. Every statistic shows its sample size and respects the minimum samples in the spec.
7. Deck advice is rule-based and explainable; AI-written text is labelled and never presented as fact.
8. No secrets in code, tests, logs, issues or CI. Tests use recorded fixtures with synthetic names and tags.
9. Agents never modify files classified as tier 3 in factory/policy.yml.
10. Every request is authenticated by Cloudflare Access and re-validated in the API (fail closed).
11. Free-tier first: any change that risks exceeding 50% of a Cloudflare daily limit needs an ADR.
12. Non-members' data is deleted 90 days after they leave the clan.

## Stack
TypeScript strict end to end · React + Vite SPA, Tailwind, shadcn/ui, ECharts, installable PWA · Hono + Zod on Cloudflare
Workers, OpenAPI 3.1 generated from Zod · D1 + Drizzle with plain SQL migrations · Cron Triggers + Queues · Workers AI (v2) ·
Cloudflare Access (email one-time PIN) · Vitest (workerd), Playwright, Stryker · pnpm with minimumReleaseAge.

## Quality bars
- Line coverage >= 80% on ingest and deck-doctor; mutation score >= 70% on stats modules.
- Today screen loads in under 2 seconds on a mid-range phone.
- WCAG 2.2 AA.
- Zero high/critical findings from CodeQL, Semgrep, OSV-Scanner or ZAP baseline.

## Governance
- Ian owns this constitution, CLAUDE.md and factory/policy.yml (tier 3).
- Changes are proposed by PR with a reason and measured by the agent eval set before adoption.
