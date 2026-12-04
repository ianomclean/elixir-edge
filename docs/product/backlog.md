# v1 backlog: one `idea` issue each, in this order

Copy each block into a new GitHub issue with the label `idea`. The spec agent turns it into a spec for you to approve.

## F1 Battle sync (foundation)
Poll my player profile every 30 minutes and my battle log every 15 minutes through the API client. Store every battle once
(de-duplicated by battle time and both players' tags), plus profile snapshots. Keep raw JSON for 30 days. Ping Healthchecks
after each successful run. Acceptance: no duplicate battles when the same battle appears in several logs; a missed run
is alerted within 2 hours.

## F2 Clan and river race sync
Poll clan profile and members every 30 minutes, the current river race every 15 minutes on war days and hourly otherwise,
the race log daily, and each member's battle log every 2 hours in jobs of 10 players. Delete non-members' data 90 days
after they leave.

## F3 Today screen
One mobile-first screen: my war decks left today and when the war day ends; clan position in the river race; trophies
and W/L since midnight (UK time); last 5 battles; today's nemesis card; latest news headline; clan UK rank and movement.

## F4 Deck doctor
Implement the rules in docs/playbook.md "How the deck doctor finds weaknesses" exactly, including the minimum sample
sizes. Every insight shows n and links to the battles behind it. Suggestions are template-based, not AI-generated.

## F5 Clan screen
Member table with trophies, Path of Legends, donations this week, war decks used today and this race, last seen.
Highlight me and show my percentile per column; show my rival (the clanmate just above me in trophies).

## F6 Rankings screen
Clan's rank in UK and global clan rankings and clan-war rankings, with score gap to the next clan up (or "not in top N"
with the gap to the lowest listed). Top 20 UK and global Path of Legends players.

## F7 Meta & news
Read official blog headlines every 6 hours (title, date, link only). Diff /cards daily and flag new or changed cards.
Sample the top 50 UK and top 100 global players' battle logs daily and show card usage and win rates, marking my deck's cards.

## F8 Fun layer
Win and three-crown streaks; badges (first 10-win day, giant-killer, war hero); clan MVP of the day. All computed from
stored data, with the rules written in the spec.

## v2 (after v1 is stable)
- AI daily recap via Workers AI, clearly labelled.
- Web push: war-deck reminder 3 hours before the war day ends; clan drops a place; balance changes posted.
