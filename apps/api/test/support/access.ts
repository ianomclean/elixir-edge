// Test-only Cloudflare Access issuer: a local RSA key pair, a JWKS served through a fetch spy,
// and a token minter. Nothing here talks to Cloudflare.
import { exportJWK, exportSPKI, generateKeyPair, SignJWT, type JWTPayload } from "jose";
import { vi } from "vitest";

export const TEAM_DOMAIN = "im-apps.cloudflareaccess.com";
export const AUD = "85ef13aa1edc4b63e2baa97ffde6702040680b9b65a6b11e3fe8c582d432f034";
export const ISSUER = `https://${TEAM_DOMAIN}`;
export const CERTS_URL = `${ISSUER}/cdn-cgi/access/certs`;
export const HEADER = "Cf-Access-Jwt-Assertion";
/** A local certs URL, as used by `pnpm dev` and e2e via ACCESS_CERTS_URL. */
export const LOCAL_CERTS_URL = "http://localhost:8788/certs";
/** Certs URLs that serve a key Access never issued (the "untrusted" key), as an attacker would. */
export const ROGUE_REMOTE_CERTS_URL = "https://evil.example/certs";
export const ROGUE_LOCAL_CERTS_URL = "http://localhost:8799/certs";
export const ROGUE_CERTS_URLS: readonly string[] = [ROGUE_REMOTE_CERTS_URL, ROGUE_LOCAL_CERTS_URL];

const KID = "test-key-1";
const trusted = await generateKeyPair("RS256", { extractable: true });
const untrusted = await generateKeyPair("RS256", { extractable: true });
const jwksOf = async (key: Parameters<typeof exportJWK>[0]) => ({
  keys: [{ ...(await exportJWK(key)), kid: KID, alg: "RS256", use: "sig" }],
});
const jwks = await jwksOf(trusted.publicKey);
const rogueJwks = await jwksOf(untrusted.publicKey);

/**
 * Serves the trusted JWKS for CERTS_URL and LOCAL_CERTS_URL, and the untrusted key's JWKS for
 * ROGUE_CERTS_URLS; any other outbound request fails.
 */
export function mockAccessCerts() {
  return vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url === CERTS_URL || url === LOCAL_CERTS_URL) return Promise.resolve(Response.json(jwks));
    if (ROGUE_CERTS_URLS.includes(url)) return Promise.resolve(Response.json(rogueJwks));
    return Promise.reject(new Error(`unexpected outbound fetch: ${url}`));
  });
}

interface MintOptions {
  claims?: JWTPayload;
  issuer?: string;
  audience?: string | string[];
  /** null leaves the exp claim out. */
  expiresIn?: string | number | null;
  notBefore?: string | number;
  signWith?: "trusted" | "untrusted";
  kid?: string;
}

/** A token shaped like Access's: RS256, kid header, iss = team domain, aud = application AUD. */
export async function mintToken(options: MintOptions = {}): Promise<string> {
  const jwt = new SignJWT({ email: "player@example.test", type: "app", ...options.claims })
    .setProtectedHeader({ alg: "RS256", kid: options.kid ?? KID })
    .setIssuer(options.issuer ?? ISSUER)
    .setAudience(options.audience ?? [AUD])
    .setSubject("00000000-0000-4000-8000-000000000001")
    .setIssuedAt();
  if (options.expiresIn !== null) jwt.setExpirationTime(options.expiresIn ?? "10m");
  if (options.notBefore !== undefined) jwt.setNotBefore(options.notBefore);
  const key = options.signWith === "untrusted" ? untrusted.privateKey : trusted.privateKey;
  return jwt.sign(key);
}

/** A token with alg "none" and no signature. */
export function unsignedToken(): string {
  const b64 = (o: object) =>
    btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: "none", kid: KID })}.${b64({ iss: ISSUER, aud: [AUD], exp: now + 600, email: "x@example.test" })}.`;
}

/**
 * An HS256 token whose HMAC secret is the trusted public key (the classic algorithm-confusion
 * attack: anyone can read the public key, so a verifier that accepts HS256 with it is broken).
 */
export async function hs256Token(): Promise<string> {
  const secret = new TextEncoder().encode(await exportSPKI(trusted.publicKey));
  return new SignJWT({ email: "player@example.test", type: "app" })
    .setProtectedHeader({ alg: "HS256", kid: KID })
    .setIssuer(ISSUER)
    .setAudience([AUD])
    .setSubject("00000000-0000-4000-8000-000000000001")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(secret);
}
