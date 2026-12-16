/** Bindings and vars from wrangler.jsonc (top level: production; env.preview: previews). */
export interface Env {
  DB: D1Database;
  JOBS: Queue<JobMessage>;
  ASSETS: Fetcher;
  /**
   * "live" calls the game API with CR_API_KEY (production). "fixtures" serves the recorded,
   * synthetic fixtures and never calls the API (the preview Worker, which has no key).
   */
  CR_API_MODE: "live" | "fixtures";
  CR_API_BASE_URL: string;
  CR_PLAYER_TAG: string;
  CR_CLAN_TAG: string;
  /** Wrangler secret, production only. The preview Worker has none. */
  CR_API_KEY?: string;
  /** Cloudflare Access team domain, e.g. im-apps.cloudflareaccess.com. */
  ACCESS_TEAM_DOMAIN: string;
  /** Cloudflare Access application audience (AUD) tag. */
  ACCESS_AUD: string;
  /**
   * Local development and e2e only: where to fetch signing keys instead of the team's certs URL.
   * Ignored unless the request is to localhost or 127.0.0.1; must then be HTTP on one of those.
   */
  ACCESS_CERTS_URL?: string;
  /** Wrangler secret, production only. Sentry is off without it (previews, local runs). */
  SENTRY_DSN?: string;
  /** Wrangler secrets, production only: Healthchecks.io check URLs for the sync jobs. */
  HC_BATTLE_SYNC_URL?: string;
  HC_CLAN_SYNC_URL?: string;
  /**
   * Wrangler secret, production only: the HMAC key for battle IDs (contracts/battle-id.md).
   * Never logged, stored or sent to error tracking. Tests and previews use a synthetic key.
   */
  BATTLE_ID_KEY?: string;
}

/** Fetch the owner's battle log and, when includeProfile, the profile (contracts/battle-sync-job.md). */
export interface BattleSyncMessage {
  kind: "battle-sync";
  /** UTC ISO-8601 time of the cron tick that sent it. */
  scheduledTime: string;
  includeProfile: boolean;
}

/** Messages on the elixir-edge-jobs queue. */
export type JobMessage = BattleSyncMessage;
