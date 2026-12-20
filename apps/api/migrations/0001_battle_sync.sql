CREATE TABLE `battle` (
	`battle_id` text PRIMARY KEY NOT NULL,
	`battle_time` text NOT NULL,
	`stored_at` text NOT NULL,
	`type` text NOT NULL,
	`game_mode_id` integer NOT NULL,
	`game_mode_name` text NOT NULL,
	`mode_class` text NOT NULL,
	`owner_crowns` integer NOT NULL,
	`opponent_crowns` integer NOT NULL,
	`result` text NOT NULL,
	CONSTRAINT "battle_mode_class_check" CHECK("battle"."mode_class" IN ('ladder_pol', 'war', 'other')),
	CONSTRAINT "battle_result_check" CHECK("battle"."result" IN ('win', 'loss', 'draw'))
);
--> statement-breakpoint
CREATE INDEX `battle_time_idx` ON `battle` (`battle_time`);--> statement-breakpoint
CREATE INDEX `battle_stored_at_idx` ON `battle` (`stored_at`);--> statement-breakpoint
CREATE TABLE `battle_player` (
	`battle_id` text NOT NULL,
	`role` text NOT NULL,
	`position` integer NOT NULL,
	`tag` text,
	`starting_trophies` integer,
	`trophy_change` integer,
	`cards` text NOT NULL,
	PRIMARY KEY(`battle_id`, `role`, `position`),
	FOREIGN KEY (`battle_id`) REFERENCES `battle`(`battle_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "battle_player_role_check" CHECK("battle_player"."role" IN ('owner', 'teammate', 'opponent'))
);
--> statement-breakpoint
CREATE INDEX `battle_player_role_tag_idx` ON `battle_player` (`role`,`tag`) WHERE "battle_player"."tag" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `profile_snapshot` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`player_tag` text NOT NULL,
	`taken_at` text NOT NULL,
	`trophies` integer NOT NULL,
	`best_trophies` integer NOT NULL,
	`pol_league_number` integer,
	`pol_trophies` integer,
	`pol_rank` integer,
	`current_deck` text NOT NULL,
	`cards` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `profile_snapshot_tag_taken_at_unique` ON `profile_snapshot` (`player_tag`,`taken_at`);--> statement-breakpoint
CREATE TABLE `quarantined_response` (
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
	CONSTRAINT "quarantined_response_endpoint_check" CHECK("quarantined_response"."endpoint" IN ('battlelog', 'player')),
	CONSTRAINT "quarantined_response_size_check" CHECK("quarantined_response"."size_bytes" <= 1048576),
	CONSTRAINT "quarantined_response_status_check" CHECK("quarantined_response"."status" IN ('pending', 'replayed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `quarantined_response_endpoint_sha_unique` ON `quarantined_response` (`endpoint`,`sha256`);--> statement-breakpoint
CREATE INDEX `quarantined_response_fetched_idx` ON `quarantined_response` (`fetched_at`);--> statement-breakpoint
CREATE TABLE `raw_response` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`endpoint` text NOT NULL,
	`tag` text NOT NULL,
	`fetched_at` text NOT NULL,
	`sha256` text NOT NULL,
	`body` blob NOT NULL,
	`parser_version` integer NOT NULL,
	CONSTRAINT "raw_response_endpoint_check" CHECK("raw_response"."endpoint" IN ('battlelog', 'player'))
);
--> statement-breakpoint
CREATE INDEX `raw_response_endpoint_tag_fetched_idx` ON `raw_response` (`endpoint`,`tag`,`fetched_at`);--> statement-breakpoint
CREATE TABLE `sync_run` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`scheduled_time` text NOT NULL,
	`started_at` text,
	`finished_at` text,
	`outcome` text NOT NULL,
	`include_profile` integer NOT NULL,
	`battles_fetched` integer,
	`battles_new` integer,
	`profile_stored` integer,
	`error_cause` text,
	CONSTRAINT "sync_run_outcome_check" CHECK("sync_run"."outcome" IN ('running', 'success', 'failed'))
);
--> statement-breakpoint
CREATE INDEX `sync_run_started_at_idx` ON `sync_run` (`started_at`);