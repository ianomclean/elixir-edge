# 0003: Fan content rules and data scope

Status: accepted
Date: 2026-12-04
Deciders: Ian McLean

## Context and problem

Elixir Edge uses Supercell's game data and card images. Supercell's Fan Content Policy allows non-commercial fan guides
and guide apps under conditions. The app also stores clanmates' public game data. (Our reading, not legal advice.)

## Decision

1. Non-commercial: no fees, subscriptions, paid features, in-app purchases or ads.
2. Every page shows the unofficiality notice: "This content is not affiliated with, endorsed, sponsored, or specifically
   approved by Supercell and Supercell is not responsible for it. For more information see Supercell's Fan Content
   Policy: www.supercell.com/fan-content-policy."
3. No Supercell or Clash Royale trademarks in the app's name, logo, manifest or domain; no domain registrations containing them.
4. Card images are shown as served by the API, unmodified. The app's own branding is original.
5. API terms accepted in the developer portal; the key is kept secret.
6. Data scope: only game data from the API, plus the title, date and link of official Clash Royale blog posts.
   Non-members' data is deleted 90 days after they leave the clan.
   This covers opponents and 2v2 teammates: their tags are deleted 90 days after a battle is stored, and their names are
   never stored in battle records (raw API responses, which contain them, are deleted 30 days after fetch).
   Access is private (Cloudflare Access). Clanmates are told about the app and invited on request.
7. Read-only: the app never asks for game logins and never automates gameplay.

An automated "fan-content" gate in CI checks the disclaimer is in the layout and banned words aren't in the name,
web manifest or configured domain.

## Triggers that reopen this decision

- Any monetisation, including ads or donations.
- Making the app public or offering it to other clans.
- Use of assets beyond what the API serves.

## Consequences

Good: clear, enforceable rules; low legal risk.

Bad: no revenue path; constraints on naming.
