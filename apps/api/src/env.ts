/** Bindings and vars from wrangler.jsonc. CR_API_KEY is a Wrangler secret. */
export interface Env {
  DB: D1Database;
  JOBS: Queue<JobMessage>;
  ASSETS: Fetcher;
  CR_API_BASE_URL: string;
  CR_PLAYER_TAG: string;
  CR_CLAN_TAG: string;
  CR_API_KEY: string;
  /** Cloudflare Access team domain, e.g. im-apps.cloudflareaccess.com. */
  ACCESS_TEAM_DOMAIN: string;
  /** Cloudflare Access application audience (AUD) tag. */
  ACCESS_AUD: string;
  /**
   * Local development and e2e only: where to fetch signing keys instead of the team's certs URL.
   * Never set in production. Must be HTTPS, or HTTP on localhost.
   */
  ACCESS_CERTS_URL?: string;
}

/** Messages on the elixir-edge-jobs queue. No job kinds exist yet. */
export interface JobMessage {
  kind: string;
}
