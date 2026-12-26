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
  /** F2 checks (specs/002-clan-river-race-sync FR-016); the clan and members job uses HC_CLAN_SYNC_URL. */
  HC_RIVER_RACE_SYNC_URL?: string;
  HC_RACE_LOG_SYNC_URL?: string;
  HC_MEMBER_BATTLE_SYNC_URL?: string;
  /** F3 checks (specs/003-today-screen FR-019). The news job sends success signals only. */
  HC_CLAN_RANKING_SYNC_URL?: string;
  HC_CARD_LIST_SYNC_URL?: string;
  HC_NEWS_SYNC_URL?: string;
  /** F4 check (specs/004-deck-doctor FR-022): the daily top-deck sample. */
  HC_TOP_DECK_SAMPLE_URL?: string;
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

/** F2 (specs/002-clan-river-race-sync/contracts/sync-jobs.md): the clan profile and member list. */
export interface ClanSyncMessage {
  kind: "clan-sync";
  scheduledTime: string;
}

/** F2: the current river race. */
export interface RiverRaceSyncMessage {
  kind: "river-race-sync";
  scheduledTime: string;
}

/** F2: the river race log; also runs retention. */
export interface RaceLogSyncMessage {
  kind: "race-log-sync";
  scheduledTime: string;
}

/** F2: the battle logs of up to 10 clan members (normalised tags, never the owner). */
export interface MemberBattleSyncMessage {
  kind: "member-battle-sync";
  scheduledTime: string;
  tags: string[];
}

/** F3 (specs/003-today-screen/contracts/sync-jobs.md): the UK clan ranking. */
export interface ClanRankingSyncMessage {
  kind: "clan-ranking-sync";
  scheduledTime: string;
}

/** F3: the game's card list. */
export interface CardListSyncMessage {
  kind: "card-list-sync";
  scheduledTime: string;
}

/** F3: the newest headline on the official blog. */
export interface NewsSyncMessage {
  kind: "news-sync";
  scheduledTime: string;
}

/**
 * F4 (specs/004-deck-doctor/contracts/top-deck-job.md): starts a sample of top players' decks. The
 * scheduled time identifies the sample in all three messages.
 */
export interface TopDeckSampleMessage {
  kind: "top-deck-sample";
  scheduledTime: string;
}

/** F4: reads up to 10 sampled players' battle logs (normalised tags). */
export interface TopDeckBatchMessage {
  kind: "top-deck-batch";
  scheduledTime: string;
  /** 1 and up. */
  batch: number;
  tags: string[];
}

/** F4: adds a sample's batches up. */
export interface TopDeckFinishMessage {
  kind: "top-deck-finish";
  scheduledTime: string;
  batches: number;
  players: number;
}

/** Messages on the elixir-edge-jobs queue. */
export type JobMessage =
  | BattleSyncMessage
  | ClanSyncMessage
  | RiverRaceSyncMessage
  | RaceLogSyncMessage
  | MemberBattleSyncMessage
  | CardListSyncMessage
  | ClanRankingSyncMessage
  | NewsSyncMessage
  | TopDeckSampleMessage
  | TopDeckBatchMessage
  | TopDeckFinishMessage;
