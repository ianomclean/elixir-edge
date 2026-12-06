// Cloudflare Access JWT check (constitution X). Access at the edge is the first control; this
// re-validates every request in the Worker so a misconfigured route or Access policy fails closed.
import type { MiddlewareHandler } from "hono";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { Env } from "../env";

export const ACCESS_HEADER = "Cf-Access-Jwt-Assertion";
const MAX_TOKEN_LENGTH = 16_384;
const TEAM_DOMAIN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.cloudflareaccess\.com$/;
// Local development hosts. The certs URL override is honoured only when both the request and the
// override URL are on one of these; production always uses the team domain's certs URL.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export interface AccessIdentity {
  /** Access user id, or empty for service tokens. */
  sub: string;
  email?: string;
}

export interface AccessVariables {
  access: AccessIdentity;
}

interface AccessConfig {
  issuer: string;
  audience: string;
  certsUrl: string;
}

/**
 * Reads and checks the Access settings. Returns null if anything is missing or malformed.
 * ACCESS_CERTS_URL is ignored unless the request itself is to localhost or 127.0.0.1.
 */
function readConfig(env: Env, requestUrl: string): AccessConfig | null {
  const team = env.ACCESS_TEAM_DOMAIN.trim().toLowerCase();
  const audience = env.ACCESS_AUD.trim();
  if (!TEAM_DOMAIN.test(team) || !/^[0-9a-f]{64}$/.test(audience)) return null;
  const issuer = `https://${team}`;
  let certsUrl = `${issuer}/cdn-cgi/access/certs`;
  if (env.ACCESS_CERTS_URL && LOCAL_HOSTS.has(new URL(requestUrl).hostname)) {
    // Local dev: the override must itself point at the local stand-in, or the check fails closed.
    if (!URL.canParse(env.ACCESS_CERTS_URL)) return null;
    const url = new URL(env.ACCESS_CERTS_URL);
    if (url.protocol !== "http:" || !LOCAL_HOSTS.has(url.hostname)) return null;
    certsUrl = url.href;
  }
  return { issuer, audience, certsUrl };
}

// One key set per certs URL per isolate; jose caches keys and refetches on an unknown kid.
const keySets = new Map<string, JWTVerifyGetKey>();
function keySet(url: string): JWTVerifyGetKey {
  let keys = keySets.get(url);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(url));
    keySets.set(url, keys);
  }
  return keys;
}

/** Rejects every request without a valid Access JWT for the configured team and AUD. */
export function accessAuth(): MiddlewareHandler<{ Bindings: Env; Variables: AccessVariables }> {
  return async (c, next) => {
    const deny = (reason: string) => {
      console.warn(
        JSON.stringify({ event: "auth.denied", reason, path: new URL(c.req.url).pathname }),
      );
      return c.json({ error: "forbidden" }, 403, { "Cache-Control": "no-store" });
    };

    const config = readConfig(c.env, c.req.url);
    if (!config) {
      console.error(JSON.stringify({ event: "auth.misconfigured" }));
      return deny("misconfigured");
    }

    const token = c.req.header(ACCESS_HEADER);
    if (!token) return deny("missing_token");
    if (token.length > MAX_TOKEN_LENGTH) return deny("token_too_large");

    try {
      const { payload } = await jwtVerify(token, keySet(config.certsUrl), {
        issuer: config.issuer,
        audience: config.audience,
        algorithms: ["RS256"],
        requiredClaims: ["exp", "iat"],
        clockTolerance: 30,
      });
      const identity: AccessIdentity = { sub: payload.sub ?? "" };
      if (typeof payload.email === "string") identity.email = payload.email;
      c.set("access", identity);
    } catch (err) {
      return deny(err instanceof Error ? err.name : "invalid_token");
    }
    await next();
  };
}
