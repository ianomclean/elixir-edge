-- Synthetic seed for the preview Worker's own D1 database (elixir-edge-preview), applied after
-- migrations on every preview deploy. Data only (INSERT OR REPLACE / OR IGNORE, DELETE FROM), and
-- every player or clan tag must come from test/fixtures; scripts/check-seed.ts enforces both.
-- Add rows here as migrations add tables. Never put real players, clans or production tags here.

INSERT OR REPLACE INTO `health` (`id`, `checked_at`) VALUES (1, '2026-12-01T00:00:00.000Z');
