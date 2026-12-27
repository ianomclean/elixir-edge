CREATE TABLE `top_deck_sample` (
	`sampled_at` text NOT NULL,
	`batch` integer NOT NULL,
	`players_read` integer NOT NULL,
	PRIMARY KEY(`sampled_at`, `batch`),
	CONSTRAINT "top_deck_sample_batch_check" CHECK("top_deck_sample"."batch" >= 0),
	CONSTRAINT "top_deck_sample_players_read_check" CHECK("top_deck_sample"."players_read" >= 0)
);
--> statement-breakpoint
CREATE TABLE `top_deck_win_condition` (
	`sampled_at` text NOT NULL,
	`batch` integer NOT NULL,
	`card_id` integer NOT NULL,
	`decks` integer NOT NULL,
	`average_elixir` real NOT NULL,
	PRIMARY KEY(`sampled_at`, `batch`, `card_id`),
	CONSTRAINT "top_deck_win_condition_batch_check" CHECK("top_deck_win_condition"."batch" >= 0),
	CONSTRAINT "top_deck_win_condition_decks_check" CHECK("top_deck_win_condition"."decks" >= 1),
	CONSTRAINT "top_deck_win_condition_average_elixir_check" CHECK("top_deck_win_condition"."average_elixir" > 0)
);
--> statement-breakpoint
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
	CONSTRAINT "quarantined_response_endpoint_check" CHECK("__new_quarantined_response"."endpoint" IN ('battlelog', 'player', 'clan', 'members', 'currentriverrace', 'riverracelog', 'clanrankings', 'cards', 'polplayers', 'toplog')),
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
	CONSTRAINT "raw_response_endpoint_check" CHECK("__new_raw_response"."endpoint" IN ('battlelog', 'player', 'clan', 'members', 'currentriverrace', 'riverracelog', 'clanrankings', 'cards', 'polplayers', 'toplog'))
);
--> statement-breakpoint
INSERT INTO `__new_raw_response`("id", "endpoint", "tag", "fetched_at", "sha256", "body", "parser_version") SELECT "id", "endpoint", "tag", "fetched_at", "sha256", "body", "parser_version" FROM `raw_response`;--> statement-breakpoint
DROP TABLE `raw_response`;--> statement-breakpoint
ALTER TABLE `__new_raw_response` RENAME TO `raw_response`;--> statement-breakpoint
CREATE INDEX `raw_response_endpoint_tag_fetched_idx` ON `raw_response` (`endpoint`,`tag`,`fetched_at`);--> statement-breakpoint
ALTER TABLE `card` ADD `elixir_cost` integer CONSTRAINT "card_elixir_cost_check" CHECK("elixir_cost" >= 0);
