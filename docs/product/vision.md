# Elixir Edge: vision and scope (PR/FAQ)

Status: draft for Phase 0 sign-off · Owner: Ian McLean

## Press release

**A Clash Royale player can now see, in five seconds, what needs doing today, why their deck loses, and how they and
their clan stack up.**

The game shows your last 25 battles and little else. Elixir Edge keeps every battle from the day it's switched on,
works out which cards and archetypes beat you, tracks the clan's river race live, compares you with your clanmates and
shows where the clan ranks in the UK and the world. It also brings in game news and balance changes. It's free, private,
and built by AI agents working inside strict automated controls.

## Who it's for

| User | Notes |
| --- | --- |
| Ian | Owner and admin |
| Clanmates (later) | Invited by email through Cloudflare Access; read-only |

## v1 screens (detail in docs/playbook.md, "What it shows you")

1. **Today**: war decks left, river race position, trophies and record today, last 5 battles, nemesis card, one headline, clan UK rank. Since F4b as in
   [specs/006-deck-doctor-v2](../../specs/006-deck-doctor-v2/spec.md).
2. **Deck doctor**: win rate per deck, cards and archetypes you lose to, coverage gaps, elixir, level gap, suggestions (rule-based). Since F4b, two
   tabs instead: your ladder deck and your war decks, what beats them, and swaps to try
   ([specs/006-deck-doctor-v2](../../specs/006-deck-doctor-v2/spec.md)).
3. **Clan**: members with trophies, Path of Legends, donations, war decks, last seen; your percentile; your rival.
4. **River race**: live standings, decks remaining, projected finish, history.
5. **Rankings**: clan in UK and global clan and war rankings, with gap to the next clan; top UK and global players.
6. **Meta & news**: official blog headlines, new or changed cards, top-player card usage and win rates.
7. **Fun layer**: streaks, badges, clan MVP of the day.

v2: AI-written daily recap, web push notifications.

## What it will never do

- Charge money, sell anything, or run ads (Supercell Fan Content Policy).
- Use Supercell or Clash Royale trademarks in its name, logo or domain, or imply endorsement.
- Ask for anyone's game login, or automate gameplay.
- Show stats without their sample size.
- Keep a non-member's data more than 90 days after they leave the clan.

## Constraints

- Cost: £0 a month beyond the existing Claude subscription.
- Time: 5–7 hours a week; v1 in about 6–8 weeks.
- Security baseline: OWASP ASVS 5.0 Level 2 (proportionate: low-sensitivity data, but the factory is the point).
- Devices: installable web app on phone and desktop.

## FAQ

**Where does the data come from?** The official Clash Royale API, through the RoyaleAPI proxy because Cloudflare
Workers have no fixed IP. See ADR-0002.

**Why poll so often?** The API returns only the last 25 battles. Anything not stored in time is gone.

**Is it allowed?** Yes, as non-commercial fan content with the required disclaimer. See ADR-0003.

**Why is the code public?** Free GitHub enforces branch protection and required checks only on public repositories,
and enforced gates are what make limited human oversight safe. See ADR-0004.

## Success measures for v1

- Today screen loads in under 2 seconds on a phone.
- No battle of yours missed for 14 consecutive days.
- Deck doctor gives at least one evidence-backed insight you agree with.
- A low-risk change goes from issue to production with no human action except labelling the issue.
