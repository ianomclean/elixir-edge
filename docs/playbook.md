# Elixir Edge — Clash Royale companion built by an agentic software factory

Dec 4, 2026 · @Ian McLean

## Summary

Elixir Edge (working name) is a private web app you check a few times a day. It shows where your decks are weak, how your clan's war is going, how you compare with your clanmates, where the clan ranks in the UK and the world, and what's changing in the game. It runs at £0 a month on top of your Claude subscription, and it's built by AI agents inside the same enforced software factory as the finance hub plan.

**Why it's a better first project.** The data is public game data with a free official API, so there's no bank-feed problem, no regulation and no sensitive data to protect. You'll use it daily, so you'll notice quickly when an agent gets something wrong. And the factory you build is the same one you'd take into an enterprise: specs, risk tiers, independent reviewer agents, automated gates and an autonomy ladder.

**What carries over from the finance hub work:** your GitHub, Cloudflare, Sentry, Grafana Cloud and Healthchecks.io accounts; the Passwords app; uv and the GitHub CLI; the public-repo decision; the TypeScript-on-Cloudflare stack; and the whole factory design. **What changes:** the product, the data source, the risk tiers' file paths, and the step-by-step guide. That guide is in the **Step-by-step guide** tab.

**The one thing to know about the data.** The official API only returns a player's **last 25 battles**. Anything older is gone unless you've stored it. Most of the app's value (deck win rates, nemesis cards, trends) therefore comes from polling regularly and keeping history. That's why battle sync is the first feature built and the first job switched on.

*Not affiliated with Supercell. See "Playing by Supercell's rules" below.*

## What it shows you

One **Today** screen answers "anything I need to do or know right now?" in five seconds. Six deeper screens sit behind it. Everything in v1 comes from the official API plus history the app stores itself; anything marked v2 waits until v1 is stable. The first two rows describe F3 and F4 as first built: [specs/006-deck-doctor-v2](../specs/006-deck-doctor-v2/spec.md) now says what each shows.

| Screen | What you see | Why you'd open it | Release |
| --- | --- | --- | --- |
| **Today** | War decks you have left today; your clan's place in the current river race; trophies and record since midnight; last 5 battles as W/L chips; today's nemesis card; one headline of game news; your clan's UK rank and movement | The few-times-a-day glance | v1 |
| **Deck doctor** | For each deck you've played: win rate, sample size, average elixir; the opponent cards you lose to most; gaps in your deck's coverage (air defence, small spell, big spell, building, tank killer); card-level gap against opponents; two or three plain-English suggestions | Find out *why* you're losing, not just that you are | v1 |
| **Clan** | Every member with trophies, Path of Legends rank, donations this week, war decks used today and this race, last seen; you highlighted, with your percentile in each column; your "rival" (the clanmate just above you) | Compare yourself; spot who isn't pulling their weight in war | v1 |
| **River race** | Your clan against the other four: fame, decks remaining, projected finish; your clan's recent race history | War day tactics and bragging rights | v1 |
| **Rankings** | Your clan in the UK and global clan rankings and clan-war rankings, with the score gap to the next clan; top UK and global Path of Legends players; your own position if you're ranked | "Where are we?" | v1 |
| **Meta & news** | Headlines from the official Clash Royale blog (balance changes, new seasons, updates); new or changed cards detected from the API's card list; the most-used cards and their win rates among top UK and global players, with your deck's cards marked | Know what's changed and what you'll face | v1 |
| **Fun layer** | Win and three-crown streaks; badges (first 10-win day, giant-killer: beating someone 10%+ higher in trophies, war hero: all 4 decks used every day of a race); clan MVP of the day; a short daily recap written by an AI model from your stats | Make it a habit, not a chore | v1 (recap in v2) |
| **Notifications** | "You have 4 war decks left and the day ends in 3 hours"; "Your clan dropped to 4th"; "Balance changes posted" | Never miss a war day | v2 (web push on the installed app) |

All screens work on your phone as an installable web app. The one hard limit to design around is the API's **25-battle window**. Stats get richer every day the app runs, and anything before day one is only what the last 25 battles show.

## How the deck doctor finds weaknesses

**Since F4b**, both screens follow [specs/006-deck-doctor-v2](../specs/006-deck-doctor-v2/spec.md#what-this-replaces), which says what changed. The deck doctor shows the ladder deck and this week's war decks, with swaps as pictures. The archetype, level and time-of-day panels below are no longer shown.

The deck doctor uses simple, explainable statistics, not a black box. Every claim it makes shows its sample size, and it stays quiet when the sample is too small. These rules go into the deck-doctor spec as acceptance criteria, so agents implement exactly this.

| Check | How it's worked out | Shown when |
| --- | --- | --- |
| Deck identity | A deck is your 8 cards sorted into a signature; a different Evolution or Hero slot counts as a different deck | Always |
| Win rate | Wins ÷ battles for that deck, by mode (ladder or Path of Legends, war, other) | 5+ battles |
| Cards you lose to | For each opponent card: your loss rate when it's in their deck, compared with your overall loss rate. Ranked by the difference, e.g. "you lose 71% when they have Mega Knight (n=14) vs 48% overall" | The card appears in 6+ of your battles |
| Archetype matchups | The opponent's win condition (Hog Rider, Golem, X-Bow and so on) is taken from a maintained list of win-condition cards; win rate per archetype | 4+ battles against it |
| Coverage gaps | Rule list: at least 2 cards that hit air, 1 small spell, 1 big spell or second spell, a win condition, a tank killer; a building is flagged as optional | Always, as a checklist |
| Elixir | Average elixir cost, compared with the average of top-player decks using your win condition | Always |
| Level gap | Your card levels against opponents' in the same battles; wins and losses split by whether you were under- or over-levelled | 10+ battles |
| Time pattern | Win rate by hour of day and by session length (tilt detector: losses after 3 losses in a row) | 20+ battles |
| Suggestions | Two or three sentences generated from the numbers above, e.g. "Your deck has one air-targeting card and you lose 70% to Balloon. Consider swapping Valkyrie for Musketeer." Template-based in v1, not invented by an AI | When a check fires |

Two safeguards keep it honest. A test suite fixes the maths on hand-made battle logs, with mutation testing to prove the tests would catch a wrong sign or an off-by-one. And every suggestion links back to the battles behind it, so you can see the evidence.

## The data: what the API gives and how it's collected

All game data comes from Supercell's official [Clash Royale API](https://developer.clashroyale.com), which is free with a developer account. API keys are locked to fixed IP addresses, and Cloudflare Workers don't have one. So calls go through the free [RoyaleAPI proxy](https://docs.royaleapi.com): you create your key for the proxy's IP (`45.79.218.79`) and call `https://proxy.royaleapi.dev/v1/...` instead of `https://api.clashroyale.com/v1/...`. Everything else is identical. The Phase 0 spike checks every endpoint below against your real tags before any code is written.

| Data | Endpoint | Poll every | Notes |
| --- | --- | --- | --- |
| Your profile, current deck, cards | `/players/{tag}` | 30 min | Trophies, Path of Legends, card levels, current deck |
| Your battles | `/players/{tag}/battlelog` | 15 min | **Last 25 only**: stored on arrival and de-duplicated by time and opponent |
| Clan profile and members | `/clans/{tag}`, `/clans/{tag}/members` | 30 min | Trophies, donations, role, last seen |
| Clanmates' battles | `/players/{tag}/battlelog` for each member | 2 hours, 10 players per job | Feeds clan comparisons and the meta |
| Live river race | `/clans/{tag}/currentriverrace` | 15 min on war days, 60 otherwise | Fame and decks used per member and per clan |
| Race history | `/clans/{tag}/riverracelog` | Daily | Finish positions over time |
| Rankings | `/locations/{id}/rankings/clans`, `/locations/{id}/rankings/clanwars`, Path of Legends player rankings | Hourly | UK and global; the UK location id is looked up from `/locations` in the spike |
| Card list | `/cards` | Daily | Diffed each day to detect new or changed cards |
| Meta sample | Battle logs of the top 50 UK and top 100 global players | Daily | Card usage and win rates among top players |
| News | Official Clash Royale blog headlines | Every 6 hours | Headline, date and link only; the spike finds a feed or a stable page to read |

**Staying inside free limits.** The Workers Free plan allows 50 outbound calls per run and 10,000 queue operations a day. So a cron job splits work into queue messages of up to 10 API calls each. That's roughly 400 messages, or about 1,200 queue operations, a day, and about 1,200 API calls a day through the proxy. Supercell doesn't publish a rate limit, so the client stays under 5 requests a second, backs off on HTTP 429 and caches responses for at least the polling interval.

**What's stored.** Snapshots (profile, clan, race) are append-only with a timestamp, so trends can be charted. Battles are stored once each, from every log that contains them, so a battle between two clanmates isn't counted twice. Player data is public game data, but it is still personal data under UK GDPR. The app keeps only what it needs and deletes a non-member's data 90 days after they leave the clan.

## The £0 bill

The whole stack runs on free tiers, with a wide margin at this scale.

| Component | Service and free allowance | Expected use | The catch |
| --- | --- | --- | --- |
| Game data | Clash Royale API: free with a developer account | About 1,200 calls/day | No published rate limit or SLA; keys are tied to an IP |
| IP proxy | RoyaleAPI proxy: free, community-run | Every API call | A third party sees your API key (a game-data key, low value); no SLA. Fallback: create a key for another fixed IP later |
| Compute | [Cloudflare Workers Free](https://developers.cloudflare.com/workers/platform/pricing/): 100,000 requests/day, 10 ms CPU per run, 50 outbound calls per run | Low thousands/day | Work split into queue jobs; stats computed in SQL |
| Database | D1: 5 GB, 5M rows read/day, 100,000 rows written/day | About 5,000 rows written/day | Screens read pre-computed summary tables |
| Jobs | Cron Triggers + [Queues](https://developers.cloudflare.com/changelog/2026-02-04-queues-free-plan/): 10,000 operations/day | About 1,200/day | Messages kept 24 hours, so failures are also logged in D1 |
| AI | [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/): 10,000 Neurons/day | A few summaries a day (v2) | Smaller open models; output is always labelled as AI-written |
| Identity | Cloudflare Access: free up to 50 users | You, plus clanmates you invite | Cloudflare may ask for a card to activate the Zero Trust Free plan; the Free plan isn't charged |
| Code and CI | GitHub Free, public repo: unlimited standard Actions minutes, enforced rulesets, CodeQL, push protection | About 60 PRs a month | Code and CI logs are public; the API key never goes in either |
| Agents | Your Claude subscription: Claude Code locally, cloud sessions, claude-code-action | Within plan limits | Shares your plan's usage limits |
| Errors and uptime | Sentry Developer, Grafana Cloud Free, Healthchecks.io | 1 project, about 6 checks | None at this scale |

**Total: £0 a month.** If you ever outgrow the free tiers, Workers Paid ($5/month) lifts every daily limit.

## Stack and architecture decisions

The stack from the finance hub playbook carries over unchanged, because it was chosen on criteria that still hold: data security, how much correctness machines can verify without a human, £0 one-person operation, agent fluency, enterprise transfer and portability. **TypeScript (strict) end to end:** a React SPA plus a Hono API on Cloudflare Workers, with D1 (SQLite) through Drizzle. A single type system spanning UI, API and database lets the compiler catch an agent's mistakes across boundaries, which matters most when nobody reads every line.

| Decision | Chosen | Why | Revisit if |
| --- | --- | --- | --- |
| Platform | Cloudflare Workers Free + D1 + Queues + Cron + Access | £0, nothing to patch, identity proxy included | A daily limit regularly passes 50% |
| API access | Official API through the RoyaleAPI proxy | Workers have no fixed IP; the proxy is the community-standard fix | The proxy becomes unreliable: move calls to a small fixed-IP host |
| Style | Modular monolith: ingest, battles, deck-doctor, clan, rankings, meta-news, ui | One deployable, one pipeline, one rollback | A second app needs the same data |
| Ingestion | Cron → Queues → one consumer, idempotent upserts, raw JSON kept 30 days | Replayable if a bug mis-parses data | Never |
| Analytics | SQL views plus TypeScript functions over stored battles, pre-computed into summary tables | Fast screens; free-tier reads stay low | Data passes about 1 GB |
| Frontend | React + Vite, Tailwind, shadcn/ui, ECharts; installable PWA | Most agent-fluent stack; works on your phone | You want a native app |
| API contract | Hono + Zod, OpenAPI 3.1 generated | One source for validation and contract | — |
| Access | Cloudflare Access: allow-list of emails, sign-in by emailed one-time PIN (GitHub sign-in can be added later) | Private by default, and invite clanmates later at no cost | You want a public site: then serve cached data only |
| AI | Workers AI for the daily recap and news summaries (v2); deck advice stays rule-based | Free, and keeps facts deterministic | — |
| Method | GitHub Spec Kit + Claude Code; reviewer agents via claude-code-action | Specs are the agents' input and your audit trail | — |

**What changed from the finance hub plan.** No bank feeds, no Lunch Flow and no regulatory scope, so it's £0 again. Risk is lower, so tier 2 moves from money logic to the stats code (deck doctor, battle de-duplication), which is where silent errors would mislead you. Ingestion has to respect an unpublished rate limit and a 25-battle window, which makes polling cadence a first-class design concern. Fan-content rules replace financial regulation.

## Reference architecture

&#91;embedded content: reference architecture · Cloudflare Workers Free\]

A cron job splits polling into small queue jobs, each of which calls the official API through the proxy and stores what comes back in D1. Screens read pre-computed summaries, so the app stays fast and inside free limits. Code reaches production only through GitHub Actions.

## Playing by Supercell's rules

A fan-made companion app is allowed under Supercell's [Fan Content Policy](https://supercell.com/en/fan-content-policy/), as long as it follows a few rules. These go into the constitution as non-negotiables. This is our reading, not legal advice.

| Rule | What it means for Elixir Edge |
| --- | --- |
| Non-commercial | No fees, subscriptions, paid features or in-app purchases. Ads would be allowed by the policy, but v1 has none |
| Disclaimer | Every page's footer carries the policy's unofficiality notice: "This content is not affiliated with, endorsed, sponsored, or specifically approved by Supercell and Supercell is not responsible for it. For more information see Supercell's Fan Content Policy: www.supercell.com/fan-content-policy." |
| No implied endorsement | The app's name, logo and domain don't use Supercell's or Clash Royale's trademarks. Hence the neutral name Elixir Edge and a neutral `workers.dev` subdomain |
| No domains with their marks | Never register a domain containing "clashroyale", "supercell" and so on |
| Don't alter their assets | Card images are shown as the API serves them, unmodified. The app's own logo and illustrations are original |
| API terms | You accept the API terms when creating a key. One key per IP, up to 10 keys per account. Keep the key secret |

**Your clanmates' data.** Their names, tags and battle results are public in the game, but storing them is still processing personal data. The app is private behind Access, keeps only game data, and deletes non-members' data after 90 days. Telling your clan what the app is, and inviting anyone who wants access, is the courteous route.

## The agentic factory

The factory replaces line-by-line human review with machine-checkable evidence, and spends your attention only where risk is. It rests on four rules:

1. **Evidence over review.** A PR merges because it carries proof: tests, mutation score, scans, contract diff and two independent agent reviews against the spec.
2. **Agents never own their gates.** Workflows, thresholds, the constitution, `CLAUDE.md` and `factory/policy.yml` are tier 3: agents can propose changes to them only when the owner asks directly in a session prompt, and never merge them.
3. **Least privilege for agents.** No production credentials, no API key, no real player data in tests. The deploy token lives only in a GitHub `production` environment.
4. **Autonomy is earned and lost on metrics.** Each level of the ladder needs four weeks at its thresholds. One escaped defect in a tier drops that tier back a level.

### Agent roles

| Role | Runs on | Triggered by | Can | Cannot |
| --- | --- | --- | --- | --- |
| Spec writer | Claude Code cloud session | You open an issue labelled `idea` | Draft `spec.md` and open a PR | Merge; touch code |
| Planner | Cloud session | Spec PR merged | Write `plan.md` and `tasks.md`; open one issue per task labelled `ready` | Merge; change the spec |
| Implementer | Cloud session, auto-fix on | Issue labelled `ready` | Branch, write code and tests, open a PR, fix its own CI failures | Merge; edit tier-3 files unless the owner asks directly in a session prompt; read secrets |
| Reviewer | claude-code-action | PR opened or updated | Check the diff against the spec and constitution; approve or request changes | Push code |
| Security reviewer | claude-code-action, security prompt | PR opened or updated | Check against ASVS L2, the fan-content rules and the threat model | Push code |
| Maintainer | Weekly scheduled Action | Cron | Triage Renovate PRs, quarantine flaky tests, fix docs drift | Merge tier 2+ |
| Ops | Action on an alert webhook | Healthchecks or Sentry alert | Read the runbook, gather evidence, open an incident issue | Deploy, roll back, change data |

The implementer normally takes one task per branch and PR; a feature PR covering all of one feature's ready tasks is allowed only on the owner's direct request, as `CLAUDE.md` describes.

### Risk tiers

A `risk-tier` job reads the changed paths against `factory/policy.yml` and posts the tier as a required check; the highest-risk file sets the PR's tier. Small T0–T1 fixes under 50 lines take a **fast lane** that skips Spec Kit.

| Tier | Covers | Who merges | Extra evidence |
| --- | --- | --- | --- |
| T0 | Docs | Auto-merge when green (from L2) | — |
| T1 | UI screens, news, rankings display | Auto-merge when green and both reviewer agents approve (from L3) | Preview passes Playwright and axe |
| T2 | Ingestion, battle de-duplication, deck-doctor maths, migrations, specs, ADRs, dependencies | You approve | Stryker mutation score ≥ 70% on changed stats modules |
| T3 | Auth, Access config, secrets handling, `.github/`, `factory/`, constitution, `CLAUDE.md` | You approve after reading the diff | CODEOWNERS (you); agents' approvals don't count |

Tests inherit the tier of the code they test, because a test-only change can quietly weaken a gate.

### Autonomy ladder

| Level | Agents may | Unlock after 4 consecutive weeks of |
| --- | --- | --- |
| L1 Assisted | Draft everything; you merge every PR | Start of Phase 2 |
| L2 | Auto-merge T0 | Agent PR acceptance ≥ 70%; no escaped defects |
| L3 | Auto-merge T0–T1 | Acceptance ≥ 80%; change failure rate < 10%; eval score ≥ 9/10 |
| L4 | Planner picks the next spec'd task from the backlog unprompted | L3 criteria plus no rollbacks |

The kill switch is a `factory-stop` label on the pinned issue, which disables every auto-merge and agent trigger.

### Gates on every PR

| Gate | Tool | Threshold |
| --- | --- | --- |
| Types and lint | `tsc --noEmit`, typescript-eslint strict | Zero errors |
| Unit and integration | Vitest in workerd, with recorded API fixtures | All pass; ≥ 80% line coverage on ingest and deck-doctor |
| Mutation | Stryker on stats modules | ≥ 70% (T2 PRs; weekly for everything) |
| End to end | Playwright running the Gherkin scenarios against the Access-protected preview | All acceptance criteria pass |
| Accessibility | axe-core | No WCAG 2.2 AA violations |
| Secrets | Gitleaks + GitHub push protection | Zero findings |
| SAST | CodeQL + Semgrep CE | No high or critical |
| Dependencies | OSV-Scanner, Dependabot alerts, licence allowlist, pnpm `minimumReleaseAge` | No high/critical with a fix |
| Contract | `oasdiff` on `openapi.json` | No unannounced breaking change |
| Fan-content check | Script: disclaimer present in the layout; no banned words in name, manifest or domain | Pass |
| Agent reviews | Reviewer + security reviewer | Both approve (T1+) |
| Risk tier | `risk-tier` job | Tier posted |

On `main`: a ruleset requiring a PR, all checks, signed commits, linear history and CODEOWNERS. Actions are pinned to commit SHAs, `GITHUB_TOKEN` is read-only by default, and each Cloudflare deploy token is held in a GitHub environment that only `main` can use. Cloudflare can't scope a token to one Worker or D1 database, so the preview token can also reach production until previews move to their own Cloudflare account (see `docs/architecture/README.md`).

## Factory flow

&#91;embedded content: factory flow · idea to production\]

A failed gate loops back to the implementer, which fixes and pushes again. Two reviewer agents with fresh context check every PR. The risk tier then decides whether the PR auto-merges or waits for you, and a failed smoke test rolls production back automatically.

## Monitor and improve

You watch two systems: the app, and the factory that changes it. Both report on a schedule, and you're only interrupted when something crosses a threshold.

| App signal | Alert when |
| --- | --- |
| Battle-sync freshness (Healthchecks ping per cron) | Your battles not synced for 2 hours: risk of losing battles beyond the 25-battle window |
| API errors | 429s or 5xx above 5% for an hour; a 403 (key or proxy IP problem) at once |
| Free-tier headroom | Any Cloudflare daily limit above 50% |
| Errors (Sentry) | New issue or spike |
| News ingest | No headlines parsed for 3 days (page layout probably changed) |

| Factory metric | Target |
| --- | --- |
| Lead time, PR opened → production | Under 1 day for T0–T1 |
| Change failure rate | Under 10% |
| Agent PR acceptance rate | Rising; drives the autonomy ladder |
| Gate catch rate | Most defects caught by gates, not by you |
| Human minutes per merged PR | Falling |
| Eval score | ≥ 9/10 golden tasks |

**Agent evals.** Keep 10 small golden tasks in `factory/evals/`, each with a fixed starting commit and a hidden acceptance test. Examples: "add a badge", "fix a de-duplication bug", "add a column to the clan table". Re-run them monthly, and whenever you change `CLAUDE.md`, the constitution or the model.

**Monthly 30-minute retro.** Review the metrics and incidents, make one change to `CLAUDE.md`, the constitution or `policy.yml`, and decide whether to promote or hold the autonomy level.

## Translating it to an enterprise

The pattern carries over intact. What changes is identity, scale and who owns policy. Three lessons transfer directly: make evidence, not review, the condition for merging; never let agents change their own gates; and grant autonomy per team and per risk tier against metrics.

| Element here | Enterprise equivalent |
| --- | --- |
| Constitution + `CLAUDE.md` | Org-wide engineering standards as versioned agent context, owned by a platform team |
| `factory/policy.yml` risk tiers | Change-risk classes aligned with ITIL standard / normal / emergency changes; T0–T1 become pre-approved standard changes with automated evidence |
| Rulesets, CODEOWNERS, protected environment | Org-level rulesets and required workflows enforcing segregation of duties |
| Reviewer and security agents | A mandatory AI review stage before human review, with findings kept as audit evidence |
| Personal OAuth token for agents | Workload identity (OIDC) or Claude through Bedrock or Vertex; spend tracked per team |
| Cloud sessions | Agent sandboxes in your own network, with egress allow-lists |
| A third-party proxy for a fixed IP | A managed egress gateway with static IPs, owned by the platform team |
| Autonomy ladder | An autonomy level per team and tier, set by an engineering governance forum |
| Factory metrics + evals | DORA plus agent metrics on the engineering dashboard; evals gate every model or prompt upgrade |

The same gates map to ISO/IEC 27001:2022 Annex A controls 8.25 (secure development life cycle), 8.28 (secure coding), 8.29 (security testing), 8.31 (separation of environments) and 8.32 (change management).

## Risks

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Battles lost beyond the 25-battle window (sync stopped) | Medium | Medium | 15-minute polling; freshness alert at 2 hours; battle sync built first |
| RoyaleAPI proxy unavailable or withdrawn | Low | High | All calls go through one client module; fallback is a key for a small fixed-IP host |
| Supercell changes or restricts the API, or a game update changes data shapes | Medium | Medium | Zod validation on every response; raw JSON kept 30 days for replay; contract tests on recorded fixtures |
| Rate-limited by the API | Low | Low | Under 5 requests/second, backoff on 429, caching |
| Fan Content Policy breach (name, ads, implied endorsement) | Low | High | Constitution rule plus the automated fan-content gate |
| An agent weakens a gate or its own instructions | Medium | High | Tier 3 plus CODEOWNERS; monthly review of every T3 change |
| Misleading stats from small samples | Medium | Medium | Minimum sample sizes in the spec; n shown on every claim; mutation-tested maths |
| API key leaks via the public repo or CI logs | Low | Medium | Secret only in Wrangler secrets; Gitleaks and push protection; rotate the key in the developer portal if exposed |
| Clanmates object to being tracked | Low | Medium | Private app, data minimisation, 90-day deletion; tell the clan |

## Sources

Checked 4 Dec 2026.

- [Clash Royale API developer portal](https://developer.clashroyale.com)
- [RoyaleAPI developer docs and proxy](https://docs.royaleapi.com) and [proxy IP note](https://docs.RoyaleAPI.com/getting_started.html)
- [Supercell Fan Content Policy](https://supercell.com/en/fan-content-policy/)
- [Clash Royale official blog](https://supercell.com/en/games/clashroyale/blog/) and [RoyaleAPI balance-change posts](https://royaleapi.com/blog/tags/balance)
- [Battle log returns the last 25 battles (RoyaleAPI forum)](https://discuss.royaleapi.com/t/exporting-api-data/31173/2)
- [Cloudflare Workers pricing and free limits](https://developers.cloudflare.com/workers/platform/pricing/), [Queues on the Free plan](https://developers.cloudflare.com/changelog/2026-02-04-queues-free-plan/), [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- [GitHub rulesets availability by plan](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)
- [Claude Code GitHub Actions](https://code.claude.com/docs/en/github-actions) and [cloud sessions](https://code.claude.com/docs/en/claude-code-on-the-web)
- [GitHub Spec Kit](https://github.com/github/spec-kit), [OWASP ASVS 5.0](https://owasp.org/www-project-application-security-verification-standard/)
