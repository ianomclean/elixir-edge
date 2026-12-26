CREATE TABLE `card` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	CONSTRAINT "card_name_check" CHECK("card"."name" <> '')
);
--> statement-breakpoint
CREATE TABLE `clan_ranking` (
	`clan_tag` text NOT NULL,
	`fetched_at` text NOT NULL,
	`rank` integer,
	`clans_listed` integer NOT NULL,
	PRIMARY KEY(`clan_tag`, `fetched_at`),
	CONSTRAINT "clan_ranking_rank_check" CHECK("clan_ranking"."rank" >= 1),
	CONSTRAINT "clan_ranking_clans_listed_check" CHECK("clan_ranking"."clans_listed" >= 1)
);
--> statement-breakpoint
CREATE TABLE `headline` (
	`id` integer PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`published_on` text NOT NULL,
	`link` text NOT NULL,
	CONSTRAINT "headline_id_check" CHECK("headline"."id" = 1),
	CONSTRAINT "headline_title_check" CHECK(length("headline"."title") BETWEEN 1 AND 200)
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
	CONSTRAINT "quarantined_response_endpoint_check" CHECK("__new_quarantined_response"."endpoint" IN ('battlelog', 'player', 'clan', 'members', 'currentriverrace', 'riverracelog', 'clanrankings', 'cards')),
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
	CONSTRAINT "raw_response_endpoint_check" CHECK("__new_raw_response"."endpoint" IN ('battlelog', 'player', 'clan', 'members', 'currentriverrace', 'riverracelog', 'clanrankings', 'cards'))
);
--> statement-breakpoint
INSERT INTO `__new_raw_response`("id", "endpoint", "tag", "fetched_at", "sha256", "body", "parser_version") SELECT "id", "endpoint", "tag", "fetched_at", "sha256", "body", "parser_version" FROM `raw_response`;--> statement-breakpoint
DROP TABLE `raw_response`;--> statement-breakpoint
ALTER TABLE `__new_raw_response` RENAME TO `raw_response`;--> statement-breakpoint
CREATE INDEX `raw_response_endpoint_tag_fetched_idx` ON `raw_response` (`endpoint`,`tag`,`fetched_at`);