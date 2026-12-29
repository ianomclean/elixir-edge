-- Synthetic seed for the preview Worker's own D1 database (elixir-edge-preview), applied after
-- migrations on every preview deploy. Data only (INSERT OR REPLACE / OR IGNORE, DELETE FROM), and
-- every player or clan tag must come from test/fixtures; scripts/check-seed.ts enforces both.
-- Add rows here as migrations add tables. Never put real players, clans or production tags here.

INSERT OR REPLACE INTO `health` (`id`, `checked_at`) VALUES (1, '2026-12-01T00:00:00.000Z');

-- Battle sync (F1): one synthetic Path of Legends battle between fixture players #PQL00000 (the
-- owner) and #PQL00008, with a made-up battle ID, and one profile snapshot. Never raw or
-- quarantined responses (FR-018). OR IGNORE, not OR REPLACE: replacing a battle row would break
-- its players' foreign key.
INSERT OR IGNORE INTO `battle` (`battle_id`, `battle_time`, `stored_at`, `type`, `game_mode_id`, `game_mode_name`, `mode_class`, `owner_crowns`, `opponent_crowns`, `result`) VALUES ('0000000000000000000000000000000000000000000000000000000000000001', '2026-12-04T09:37:32.819Z', '2026-12-04T09:45:00.000Z', 'pathOfLegend', 72000464, 'Ranked1v1_NewArena2', 'ladder_pol', 1, 0, 'win');
INSERT OR IGNORE INTO `battle_player` (`battle_id`, `role`, `position`, `tag`, `starting_trophies`, `trophy_change`, `cards`) VALUES ('0000000000000000000000000000000000000000000000000000000000000001', 'owner', 0, '#PQL00000', NULL, 30, '[{"id":26000064,"level":16,"maxLevel":16,"evolutionLevel":1,"slot":"evolution","position":0},{"id":26000014,"level":14,"maxLevel":14,"evolutionLevel":2,"slot":"hero","position":1},{"id":27000000,"level":16,"maxLevel":16,"evolutionLevel":1,"slot":"evolution","position":2},{"id":26000049,"level":16,"maxLevel":16,"evolutionLevel":null,"slot":null,"position":3},{"id":26000021,"level":14,"maxLevel":14,"evolutionLevel":null,"slot":null,"position":4},{"id":28000001,"level":16,"maxLevel":16,"evolutionLevel":null,"slot":null,"position":5},{"id":26000007,"level":11,"maxLevel":11,"evolutionLevel":null,"slot":null,"position":6},{"id":26000000,"level":16,"maxLevel":16,"evolutionLevel":null,"slot":null,"position":7}]');
INSERT OR IGNORE INTO `battle_player` (`battle_id`, `role`, `position`, `tag`, `starting_trophies`, `trophy_change`, `cards`) VALUES ('0000000000000000000000000000000000000000000000000000000000000001', 'opponent', 0, '#PQL00008', NULL, NULL, '[{"id":27000000,"level":16,"maxLevel":16,"evolutionLevel":1,"slot":"evolution","position":0},{"id":26000038,"level":13,"maxLevel":14,"evolutionLevel":2,"slot":"hero","position":1},{"id":26000014,"level":13,"maxLevel":14,"evolutionLevel":2,"slot":"hero","position":2},{"id":28000000,"level":13,"maxLevel":14,"evolutionLevel":null,"slot":null,"position":3},{"id":28000011,"level":7,"maxLevel":8,"evolutionLevel":null,"slot":null,"position":4},{"id":26000021,"level":14,"maxLevel":14,"evolutionLevel":null,"slot":null,"position":5},{"id":26000030,"level":14,"maxLevel":16,"evolutionLevel":null,"slot":null,"position":6},{"id":26000010,"level":15,"maxLevel":16,"evolutionLevel":null,"slot":null,"position":7}]');
INSERT OR IGNORE INTO `profile_snapshot` (`player_tag`, `taken_at`, `trophies`, `best_trophies`, `pol_league_number`, `pol_trophies`, `pol_rank`, `current_deck`, `cards`) VALUES ('#PQL00000', '2026-12-04T10:00:00.000Z', 14000, 14000, 1, 0, NULL, '[{"id":26000064,"level":16,"maxLevel":16,"evolutionLevel":1,"slot":"evolution","position":0},{"id":26000014,"level":14,"maxLevel":14,"evolutionLevel":2,"slot":"hero","position":1},{"id":26000007,"level":11,"maxLevel":11,"evolutionLevel":1,"slot":"evolution","position":2},{"id":26000049,"level":16,"maxLevel":16,"evolutionLevel":1,"slot":"evolution","position":3},{"id":26000021,"level":14,"maxLevel":14,"evolutionLevel":null,"slot":null,"position":4},{"id":28000001,"level":16,"maxLevel":16,"evolutionLevel":null,"slot":null,"position":5},{"id":26000010,"level":16,"maxLevel":16,"evolutionLevel":null,"slot":null,"position":6},{"id":26000000,"level":16,"maxLevel":16,"evolutionLevel":3,"slot":null,"position":7}]', '[{"id":26000025,"level":8,"maxLevel":11,"evolutionLevel":null},{"id":26000058,"level":10,"maxLevel":11,"evolutionLevel":null},{"id":26000047,"level":11,"maxLevel":16,"evolutionLevel":null}]');

-- Clan and river race sync (F2): the fixture clan #PQL00002 with the owner and one clanmate from
-- clan.json, one race snapshot (clans and a participant from currentriverrace.json) and one finished
-- race. Fixed ids, OR IGNORE, so applying the seed twice changes nothing.
INSERT OR IGNORE INTO `clan_snapshot` (`id`, `clan_tag`, `taken_at`, `name`, `clan_score`, `clan_war_trophies`, `member_count`) VALUES (1, '#PQL00002', '2026-12-04T10:00:00.000Z', 'Test Clan 01', 138419, 4658, 5);
INSERT OR IGNORE INTO `clan_member` (`tag`, `name`, `first_seen_at`, `left_at`) VALUES ('#PQL00000', 'Test Player 001', '2026-12-04T10:00:00.000Z', NULL);
INSERT OR IGNORE INTO `clan_member` (`tag`, `name`, `first_seen_at`, `left_at`) VALUES ('#PQL00028', 'Test Player 008', '2026-12-04T10:00:00.000Z', NULL);
INSERT OR IGNORE INTO `member_snapshot` (`id`, `tag`, `taken_at`, `role`, `trophies`, `donations`, `last_seen`) VALUES (1, '#PQL00000', '2026-12-04T10:00:00.000Z', 'member', 14000, 120, '2026-12-04T09:50:00.000Z');
INSERT OR IGNORE INTO `member_snapshot` (`id`, `tag`, `taken_at`, `role`, `trophies`, `donations`, `last_seen`) VALUES (2, '#PQL00028', '2026-12-04T10:00:00.000Z', 'member', 14000, 194, '2026-12-04T09:41:54.000Z');
INSERT OR IGNORE INTO `race_snapshot` (`id`, `clan_tag`, `taken_at`, `period_type`, `period_index`) VALUES (1, '#PQL00002', '2026-12-04T10:00:00.000Z', 'colosseum', 32);
INSERT OR IGNORE INTO `race_clan` (`snapshot_id`, `clan_tag`, `name`, `fame`, `decks_used_today`, `finish_time`) VALUES (1, '#PQL00002', 'Test Clan 01', 50600, 0, NULL);
INSERT OR IGNORE INTO `race_clan` (`snapshot_id`, `clan_tag`, `name`, `fame`, `decks_used_today`, `finish_time`) VALUES (1, '#PQL0002R', 'Test Clan 09', 53300, 0, NULL);
INSERT OR IGNORE INTO `race_participant` (`snapshot_id`, `tag`, `fame`, `decks_used_today`, `decks_used`) VALUES (1, '#PQL0002L', 0, 0, 0);
INSERT OR IGNORE INTO `finished_race` (`id`, `season_id`, `section_index`, `finished_at`, `trophy_change`) VALUES (1, 130, 0, '2026-11-30T09:44:10.000Z', 20);
INSERT OR IGNORE INTO `finished_race_clan` (`race_id`, `rank`, `clan_tag`, `name`, `fame`) VALUES (1, 1, '#PQL00002', 'Test Clan 01', 10000);

-- Today screen (F3): ranking records either side of midnight UK time, the names of cards used in the
-- battle above, a made-up headline and the runs the screen takes its fetch times from.
INSERT OR IGNORE INTO `clan_ranking` (`clan_tag`, `fetched_at`, `rank`, `clans_listed`) VALUES ('#PQL00002', '2026-12-03T23:45:02.000Z', 121, 999);
INSERT OR IGNORE INTO `clan_ranking` (`clan_tag`, `fetched_at`, `rank`, `clans_listed`) VALUES ('#PQL00002', '2026-12-04T09:45:02.000Z', 119, 999);
INSERT OR IGNORE INTO `card` (`id`, `name`) VALUES (26000000, 'Knight'), (26000014, 'Musketeer'), (26000021, 'Hog Rider'), (27000000, 'Cannon'), (28000000, 'Fireball');
INSERT OR IGNORE INTO `headline` (`id`, `title`, `published_on`, `link`) VALUES (1, 'Test headline: season update', '2026-12-01', 'https://supercell.com/en/games/clashroyale/blog/');
INSERT OR IGNORE INTO `sync_run` (`id`, `kind`, `scheduled_time`, `started_at`, `finished_at`, `outcome`, `include_profile`, `battles_fetched`, `battles_new`) VALUES (1, 'battle-sync', '2026-12-04T10:00:00.000Z', '2026-12-04T10:00:01.000Z', '2026-12-04T10:00:02.000Z', 'success', 1, 1, 1);
INSERT OR IGNORE INTO `sync_run` (`id`, `kind`, `scheduled_time`, `started_at`, `finished_at`, `outcome`, `include_profile`) VALUES (2, 'news-sync', '2026-12-04T09:15:00.000Z', '2026-12-04T09:15:01.000Z', '2026-12-04T09:15:02.000Z', 'success', 0);

-- Deck doctor (F4): the other cards of the battle above with their elixir costs, and one complete top-deck
-- sample. F3's five cards have no cost here, as on a database that had F3 first.
INSERT OR IGNORE INTO `card` (`id`, `name`, `elixir_cost`) VALUES (26000007, 'Witch', 5), (26000049, 'Bats', 2), (26000064, 'Firecracker', 3), (28000001, 'Arrows', 3), (26000010, 'Skeletons', 1), (26000030, 'Ice Spirit', 1), (26000038, 'Ice Golem', 2), (28000011, 'The Log', 2);
INSERT OR IGNORE INTO `top_deck_sample` (`sampled_at`, `batch`, `players_read`) VALUES ('2026-12-04T07:15:00.000Z', 0, 141);
INSERT OR IGNORE INTO `top_deck_win_condition` (`sampled_at`, `batch`, `card_id`, `decks`, `average_elixir`) VALUES ('2026-12-04T07:15:00.000Z', 0, 26000021, 12, 3.1);

-- Deck doctor v2 (F4b): how sampled Hog Rider decks did with each other card, and with fewer than 20 battles.
INSERT OR IGNORE INTO `top_deck_pair` (`sampled_at`, `batch`, `win_condition_id`, `card_id`, `battles`, `wins`) VALUES ('2026-12-04T07:15:00.000Z', 0, 26000021, 26000014, 80, 41), ('2026-12-04T07:15:00.000Z', 0, 26000021, 28000011, 19, 12);

-- The pictures of every card above, as recorded in the fixtures (F4b). OR REPLACE, as an earlier preview may
-- have stored the card without them, and the seed guard allows no UPDATE. Names and costs are as above.
INSERT OR REPLACE INTO `card` (`id`, `name`, `elixir_cost`, `picture`, `picture_evolution`, `picture_hero`) VALUES
  (26000000, 'Knight', NULL, 'https://api-assets.clashroyale.com/cards/300/jAj1Q5rclXxU9kVImGqSJxa4wEMfEhvwNQ_4jiGUuqg.png', 'https://api-assets.clashroyale.com/cardevolutions/300/jAj1Q5rclXxU9kVImGqSJxa4wEMfEhvwNQ_4jiGUuqg.png', 'https://api-assets.clashroyale.com/cardheroes/300/jAj1Q5rclXxU9kVImGqSJxa4wEMfEhvwNQ_4jiGUuqg.png'),
  (26000014, 'Musketeer', NULL, 'https://api-assets.clashroyale.com/cards/300/Tex1C48UTq9FKtAX-3tzG0FJmc9jzncUZG3bb5Vf-Ds.png', 'https://api-assets.clashroyale.com/cardevolutions/300/Tex1C48UTq9FKtAX-3tzG0FJmc9jzncUZG3bb5Vf-Ds.png', 'https://api-assets.clashroyale.com/cardheroes/300/Tex1C48UTq9FKtAX-3tzG0FJmc9jzncUZG3bb5Vf-Ds.png'),
  (26000021, 'Hog Rider', NULL, 'https://api-assets.clashroyale.com/cards/300/Ubu0oUl8tZkusnkZf8Xv9Vno5IO29Y-jbZ4fhoNJ5oc.png', NULL, NULL),
  (27000000, 'Cannon', NULL, 'https://api-assets.clashroyale.com/cards/300/nZK1y-beLxO5vnlyUhK6-2zH2NzXJwqykcosqQ1cmZ8.png', 'https://api-assets.clashroyale.com/cardevolutions/300/nZK1y-beLxO5vnlyUhK6-2zH2NzXJwqykcosqQ1cmZ8.png', NULL),
  (28000000, 'Fireball', NULL, 'https://api-assets.clashroyale.com/cards/300/lZD9MILQv7O-P3XBr_xOLS5idwuz3_7Ws9G60U36yhc.png', NULL, NULL),
  (26000007, 'Witch', 5, 'https://api-assets.clashroyale.com/cards/300/cfwk1vzehVyHC-uloEIH6NOI0hOdofCutR5PyhIgO6w.png', 'https://api-assets.clashroyale.com/cardevolutions/300/cfwk1vzehVyHC-uloEIH6NOI0hOdofCutR5PyhIgO6w.png', NULL),
  (26000049, 'Bats', 2, 'https://api-assets.clashroyale.com/cards/300/EnIcvO21hxiNpoI-zO6MDjLmzwPbq8Z4JPo2OKoVUjU.png', 'https://api-assets.clashroyale.com/cardevolutions/300/EnIcvO21hxiNpoI-zO6MDjLmzwPbq8Z4JPo2OKoVUjU.png', NULL),
  (26000064, 'Firecracker', 3, 'https://api-assets.clashroyale.com/cards/300/c1rL3LO1U2D9-TkeFfAC18gP3AO8ztSwrcHMZplwL2Q.png', 'https://api-assets.clashroyale.com/cardevolutions/300/c1rL3LO1U2D9-TkeFfAC18gP3AO8ztSwrcHMZplwL2Q.png', NULL),
  (28000001, 'Arrows', 3, 'https://api-assets.clashroyale.com/cards/300/Flsoci-Y6y8ZFVi5uRFTmgkPnCmMyMVrU7YmmuPvSBo.png', NULL, NULL),
  (26000010, 'Skeletons', 1, 'https://api-assets.clashroyale.com/cards/300/oO7iKMU5m0cdxhYPZA3nWQiAUh2yoGgdThLWB1rVSec.png', 'https://api-assets.clashroyale.com/cardevolutions/300/oO7iKMU5m0cdxhYPZA3nWQiAUh2yoGgdThLWB1rVSec.png', NULL),
  (26000030, 'Ice Spirit', 1, 'https://api-assets.clashroyale.com/cards/300/lv1budiafU9XmSdrDkk0NYyqASAFYyZ06CPysXKZXlA.png', 'https://api-assets.clashroyale.com/cardevolutions/300/lv1budiafU9XmSdrDkk0NYyqASAFYyZ06CPysXKZXlA.png', NULL),
  (26000038, 'Ice Golem', 2, 'https://api-assets.clashroyale.com/cards/300/r05cmpwV1o7i7FHodtZwW3fmjbXCW34IJCsDEV5cZC4.png', NULL, 'https://api-assets.clashroyale.com/cardheroes/300/r05cmpwV1o7i7FHodtZwW3fmjbXCW34IJCsDEV5cZC4.png'),
  (28000011, 'The Log', 2, 'https://api-assets.clashroyale.com/cards/300/_iDwuDLexHPFZ_x4_a0eP-rxCS6vwWgTs6DLauwwoaY.png', NULL, NULL);
