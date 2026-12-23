CREATE TABLE `clan_member` (
	`tag` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`first_seen_at` text NOT NULL,
	`left_at` text
);
--> statement-breakpoint
CREATE INDEX `clan_member_left_at_idx` ON `clan_member` (`left_at`);--> statement-breakpoint
CREATE TABLE `clan_snapshot` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`clan_tag` text NOT NULL,
	`taken_at` text NOT NULL,
	`name` text NOT NULL,
	`clan_score` integer NOT NULL,
	`clan_war_trophies` integer NOT NULL,
	`member_count` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `clan_snapshot_tag_taken_at_unique` ON `clan_snapshot` (`clan_tag`,`taken_at`);--> statement-breakpoint
CREATE TABLE `finished_race` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`season_id` integer NOT NULL,
	`section_index` integer NOT NULL,
	`finished_at` text NOT NULL,
	`trophy_change` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `finished_race_season_section_unique` ON `finished_race` (`season_id`,`section_index`);--> statement-breakpoint
CREATE TABLE `finished_race_clan` (
	`race_id` integer NOT NULL,
	`rank` integer NOT NULL,
	`clan_tag` text NOT NULL,
	`name` text NOT NULL,
	`fame` integer NOT NULL,
	PRIMARY KEY(`race_id`, `clan_tag`),
	FOREIGN KEY (`race_id`) REFERENCES `finished_race`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `member_snapshot` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tag` text NOT NULL,
	`taken_at` text NOT NULL,
	`role` text NOT NULL,
	`trophies` integer NOT NULL,
	`donations` integer NOT NULL,
	`last_seen` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `member_snapshot_tag_taken_at_unique` ON `member_snapshot` (`tag`,`taken_at`);--> statement-breakpoint
CREATE TABLE `race_clan` (
	`snapshot_id` integer NOT NULL,
	`clan_tag` text NOT NULL,
	`name` text NOT NULL,
	`fame` integer NOT NULL,
	`decks_used_today` integer NOT NULL,
	`finish_time` text,
	PRIMARY KEY(`snapshot_id`, `clan_tag`),
	FOREIGN KEY (`snapshot_id`) REFERENCES `race_snapshot`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `race_participant` (
	`snapshot_id` integer NOT NULL,
	`tag` text NOT NULL,
	`fame` integer NOT NULL,
	`decks_used_today` integer NOT NULL,
	`decks_used` integer NOT NULL,
	PRIMARY KEY(`snapshot_id`, `tag`),
	FOREIGN KEY (`snapshot_id`) REFERENCES `race_snapshot`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `race_participant_tag_idx` ON `race_participant` (`tag`);--> statement-breakpoint
CREATE TABLE `race_snapshot` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`clan_tag` text NOT NULL,
	`taken_at` text NOT NULL,
	`period_type` text NOT NULL,
	`period_index` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `race_snapshot_tag_taken_at_unique` ON `race_snapshot` (`clan_tag`,`taken_at`);--> statement-breakpoint
CREATE INDEX `race_snapshot_taken_at_idx` ON `race_snapshot` (`taken_at`);--> statement-breakpoint
-- Rebuilds battle_player to change its role CHECK. No table references battle_player, so dropping it
-- needs no foreign-key pragma (D1 runs migrations in a transaction, where foreign_keys can't change).
CREATE TABLE `__new_battle_player` (
	`battle_id` text NOT NULL,
	`role` text NOT NULL,
	`position` integer NOT NULL,
	`tag` text,
	`starting_trophies` integer,
	`trophy_change` integer,
	`cards` text NOT NULL,
	PRIMARY KEY(`battle_id`, `role`, `position`),
	FOREIGN KEY (`battle_id`) REFERENCES `battle`(`battle_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "battle_player_role_check" CHECK("__new_battle_player"."role" IN ('owner', 'member', 'teammate', 'opponent'))
);
--> statement-breakpoint
INSERT INTO `__new_battle_player`("battle_id", "role", "position", "tag", "starting_trophies", "trophy_change", "cards") SELECT "battle_id", "role", "position", "tag", "starting_trophies", "trophy_change", "cards" FROM `battle_player`;--> statement-breakpoint
DROP TABLE `battle_player`;--> statement-breakpoint
ALTER TABLE `__new_battle_player` RENAME TO `battle_player`;--> statement-breakpoint
CREATE INDEX `battle_player_role_tag_idx` ON `battle_player` (`role`,`tag`) WHERE "battle_player"."tag" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `battle_player_tag_idx` ON `battle_player` (`tag`) WHERE "battle_player"."tag" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `__new_quarantined_response` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`endpoint` text NOT NULL,
	`tag` text NOT NULL,
	`fetched_at` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`sha256` text NOT NULL,
	`issues` text NOT NULL,
	`body` blob NOT NULL,
	`status` text NOT NULL,
	`replayed_at` text,
	CONSTRAINT "quarantined_response_endpoint_check" CHECK("__new_quarantined_response"."endpoint" IN ('battlelog', 'player', 'clan', 'members', 'currentriverrace', 'riverracelog')),
	CONSTRAINT "quarantined_response_size_check" CHECK("__new_quarantined_response"."size_bytes" <= 1048576),
	CONSTRAINT "quarantined_response_status_check" CHECK("__new_quarantined_response"."status" IN ('pending', 'replayed'))
);
--> statement-breakpoint
INSERT INTO `__new_quarantined_response`("id", "endpoint", "tag", "fetched_at", "size_bytes", "sha256", "issues", "body", "status", "replayed_at") SELECT "id", "endpoint", "tag", "fetched_at", "size_bytes", "sha256", "issues", "body", "status", "replayed_at" FROM `quarantined_response`;--> statement-breakpoint
DROP TABLE `quarantined_response`;--> statement-breakpoint
ALTER TABLE `__new_quarantined_response` RENAME TO `quarantined_response`;--> statement-breakpoint
CREATE UNIQUE INDEX `quarantined_response_endpoint_sha_unique` ON `quarantined_response` (`endpoint`,`sha256`);--> statement-breakpoint
CREATE INDEX `quarantined_response_fetched_idx` ON `quarantined_response` (`fetched_at`);--> statement-breakpoint
CREATE TABLE `__new_raw_response` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`endpoint` text NOT NULL,
	`tag` text NOT NULL,
	`fetched_at` text NOT NULL,
	`sha256` text NOT NULL,
	`body` blob NOT NULL,
	`parser_version` integer NOT NULL,
	CONSTRAINT "raw_response_endpoint_check" CHECK("__new_raw_response"."endpoint" IN ('battlelog', 'player', 'clan', 'members', 'currentriverrace', 'riverracelog'))
);
--> statement-breakpoint
INSERT INTO `__new_raw_response`("id", "endpoint", "tag", "fetched_at", "sha256", "body", "parser_version") SELECT "id", "endpoint", "tag", "fetched_at", "sha256", "body", "parser_version" FROM `raw_response`;--> statement-breakpoint
DROP TABLE `raw_response`;--> statement-breakpoint
ALTER TABLE `__new_raw_response` RENAME TO `raw_response`;--> statement-breakpoint
CREATE INDEX `raw_response_endpoint_tag_fetched_idx` ON `raw_response` (`endpoint`,`tag`,`fetched_at`);--> statement-breakpoint
ALTER TABLE `sync_run` ADD `members_listed` integer;--> statement-breakpoint
ALTER TABLE `sync_run` ADD `members_joined` integer;--> statement-breakpoint
ALTER TABLE `sync_run` ADD `members_left` integer;