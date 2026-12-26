import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

// Tests and previews use a synthetic BATTLE_ID_KEY (FR-019); the real one is a Wrangler secret.
describe("the test environment's BATTLE_ID_KEY", () => {
  it("is a non-empty synthetic key", () => {
    expect(env.BATTLE_ID_KEY).toBeTypeOf("string");
    expect(env.BATTLE_ID_KEY?.length ?? 0).toBeGreaterThan(0);
    expect(env.BATTLE_ID_KEY).toMatch(/test/);
    expect(env.BATTLE_ID_KEY).toMatch(/not-a-secret/);
  });

  it("does not look like a production key (32 random bytes as hex or base64)", () => {
    const key = env.BATTLE_ID_KEY ?? "";
    expect(key).not.toMatch(/^[0-9a-f]{64}$/i);
    expect(key).not.toMatch(/^[A-Za-z0-9+/]{43}=$/);
  });
});

// Health-check URLs are Wrangler secrets in production only (FR-016): with none set in tests, no
// test run can ping a real check, for F1 or any F2 job.
describe("the test environment's health-check URLs", () => {
  const names = [
    "HC_BATTLE_SYNC_URL",
    "HC_CLAN_SYNC_URL",
    "HC_RIVER_RACE_SYNC_URL",
    "HC_RACE_LOG_SYNC_URL",
    "HC_MEMBER_BATTLE_SYNC_URL",
    "HC_CLAN_RANKING_SYNC_URL",
    "HC_CARD_LIST_SYNC_URL",
    "HC_NEWS_SYNC_URL",
    "HC_TOP_DECK_SAMPLE_URL",
  ] as const satisfies readonly (keyof typeof env)[];

  it.each(names)("%s is not set", (name) => {
    expect(env[name]).toBeUndefined();
  });
});
