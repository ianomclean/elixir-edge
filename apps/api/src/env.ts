/** Bindings and vars from wrangler.jsonc. CR_API_KEY is a Wrangler secret. */
export interface Env {
  DB: D1Database;
  JOBS: Queue<JobMessage>;
  ASSETS: Fetcher;
  CR_API_BASE_URL: string;
  CR_PLAYER_TAG: string;
  CR_CLAN_TAG: string;
  CR_API_KEY: string;
}

/** Messages on the elixir-edge-jobs queue. No job kinds exist yet. */
export interface JobMessage {
  kind: string;
}
