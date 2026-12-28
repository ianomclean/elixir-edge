import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { PICTURE_ORIGIN } from "../src/cards/pictures";
import { securityHeaders } from "../src/security-headers";

// What the pages may load from elsewhere (specs/006-deck-doctor-v2 FR-005, FR-019).
async function headers(): Promise<Headers> {
  const app = new Hono();
  app.use(securityHeaders);
  app.get("/", (c) => c.text("ok"));
  return (await app.request("/")).headers;
}

describe("the content security policy (FR-005)", () => {
  it("lets pictures come from the game API's picture host and nowhere else outside", async () => {
    const policy = (await headers()).get("content-security-policy") ?? "";
    const directives = policy.split("; ");
    expect(directives).toContain(`img-src 'self' data: ${PICTURE_ORIGIN}`);
    const outside = directives.filter((d) => /https?:|\*|\.com/.test(d));
    expect(outside).toEqual([`img-src 'self' data: https://api-assets.clashroyale.com`]);
  });

  it("sends no referrer with a picture or a copied deck's link (FR-005, FR-019)", async () => {
    expect((await headers()).get("referrer-policy")).toBe("no-referrer");
    expect((await headers()).get("cross-origin-opener-policy")).toBe("same-origin");
  });
});
