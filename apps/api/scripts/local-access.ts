// Local stand-in for Cloudflare Access, for `pnpm dev` and e2e only. It makes a throwaway RSA key,
// serves its JWKS and mints tokens for the real team domain and AUD from wrangler.jsonc, then runs
// the given command (wrangler dev) with ACCESS_CERTS_URL pointing here. The Worker honours that
// override only for requests to localhost or 127.0.0.1. The key lives in memory and dies with this process.
//
// Usage: node apps/api/scripts/local-access.ts wrangler dev [args...]
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

const PORT = 8788;
const config = readFileSync(new URL("../../../wrangler.jsonc", import.meta.url), "utf8");
const varOf = (name: string): string => {
  const match = new RegExp(`"${name}"\\s*:\\s*"([^"]+)"`).exec(config);
  if (!match?.[1]) throw new Error(`${name} not found in wrangler.jsonc`);
  return match[1];
};
const issuer = `https://${varOf("ACCESS_TEAM_DOMAIN")}`;
const audience = varOf("ACCESS_AUD");

const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwks = {
  keys: [{ ...(await exportJWK(publicKey)), kid: "local-dev", alg: "RS256", use: "sig" }],
};

const mint = () =>
  new SignJWT({ email: "dev@localhost", type: "app" })
    .setProtectedHeader({ alg: "RS256", kid: "local-dev" })
    .setIssuer(issuer)
    .setAudience([audience])
    .setSubject("local-dev")
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(privateKey);

const server = createServer((req, res) => {
  if (req.url === "/certs") {
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(jwks));
  } else if (req.url === "/token") {
    void mint().then((token) => res.writeHead(200, { "Content-Type": "text/plain" }).end(token));
  } else {
    res.writeHead(404).end();
  }
});
server.listen(PORT, "127.0.0.1");

const [command, ...args] = process.argv.slice(2);
if (!command) throw new Error("usage: local-access.ts <command> [args...]");
const child = spawn(
  command,
  [...args, "--var", `ACCESS_CERTS_URL:http://localhost:${String(PORT)}/certs`],
  {
    stdio: "inherit",
  },
);
const stop = () => child.kill("SIGTERM");
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.on("exit", (code) => {
  server.close();
  process.exit(code ?? 0);
});
