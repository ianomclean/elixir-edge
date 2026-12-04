# 0001: Host on Cloudflare Workers Free

Status: accepted
Date: 2026-12-04
Deciders: Ian McLean

## Context and problem

A private web app, checked a few times a day by one person (and later a few clanmates), with background polling of a
game API. It must cost £0, need no servers to patch and be operable by one person.

## Options considered

| Option | Verdict |
| --- | --- |
| Cloudflare Workers Free + D1 + Queues + Cron + Access | Chosen |
| A small VPS with a fixed IP (would avoid the API proxy) | Costs money and needs patching; rejected for v1, kept as the proxy fallback |
| Supabase + Vercel | Free projects pause when idle; two vendors |
| Self-hosted at home | We own patching, uptime and remote access |

## Decision

One Worker serves the React app and the Hono API; D1 stores data; Cron Triggers and Queues run polling jobs;
Cloudflare Access (allow-listed emails, emailed one-time PIN) protects all traffic including workers.dev and preview URLs.
The workers.dev subdomain is neutral and contains no Supercell trademarks (ADR-0003).

Free-plan limits that shape the design (checked 24 Nov 2026):

| Limit | Free allowance | Design response |
| --- | --- | --- |
| Workers | 100,000 requests/day; 10 ms CPU and 50 outbound calls per run | Jobs of at most 10 API calls; stats pre-computed |
| D1 | 5 GB; 5M rows read/day; 100,000 rows written/day | Summary tables for screens |
| Queues | 10,000 operations/day; 24-hour retention | About 1,200 operations/day; failures also logged in D1 |
| Workers Logs | 200,000 events/day; 3-day retention | Key events copied to Grafana Cloud |

## Consequences

Good: £0, nothing to patch, identity enforced before our code runs.

Bad: no fixed outbound IP (hence ADR-0002's proxy); hard daily limits.

Revisit if: a daily limit regularly exceeds 50%; the proxy becomes unreliable (then a fixed-IP host for API calls only).
