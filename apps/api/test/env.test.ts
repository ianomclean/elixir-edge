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
