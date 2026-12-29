CREATE TABLE `top_deck_pair` (
	`sampled_at` text NOT NULL,
	`batch` integer NOT NULL,
	`win_condition_id` integer NOT NULL,
	`card_id` integer NOT NULL,
	`battles` integer NOT NULL,
	`wins` integer NOT NULL,
	PRIMARY KEY(`sampled_at`, `batch`, `win_condition_id`, `card_id`),
	CONSTRAINT "top_deck_pair_batch_check" CHECK("top_deck_pair"."batch" >= 0),
	CONSTRAINT "top_deck_pair_card_check" CHECK("top_deck_pair"."card_id" <> "top_deck_pair"."win_condition_id"),
	CONSTRAINT "top_deck_pair_battles_check" CHECK("top_deck_pair"."battles" >= 1),
	CONSTRAINT "top_deck_pair_wins_check" CHECK("top_deck_pair"."wins" BETWEEN 0 AND "top_deck_pair"."battles")
);
--> statement-breakpoint
ALTER TABLE `card` ADD `picture` text CONSTRAINT "card_picture_check" CHECK("picture" LIKE 'https://api-assets.clashroyale.com/%');--> statement-breakpoint
ALTER TABLE `card` ADD `picture_evolution` text CONSTRAINT "card_picture_evolution_check" CHECK("picture_evolution" LIKE 'https://api-assets.clashroyale.com/%');--> statement-breakpoint
ALTER TABLE `card` ADD `picture_hero` text CONSTRAINT "card_picture_hero_check" CHECK("picture_hero" LIKE 'https://api-assets.clashroyale.com/%');
