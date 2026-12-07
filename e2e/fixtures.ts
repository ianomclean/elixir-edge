import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

const { CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET } = process.env;

/**
 * Every request is signed in. Against a preview, it carries an Access service token, which
 * Cloudflare Access exchanges for the JWT the Worker checks. Locally, it carries a JWT from the
 * local Access stand-in, as Access would add it.
 */
export const test = base.extend({
  extraHTTPHeaders: async ({}, use) => {
    if (CF_ACCESS_CLIENT_ID && CF_ACCESS_CLIENT_SECRET) {
      await use({
        "CF-Access-Client-Id": CF_ACCESS_CLIENT_ID,
        "CF-Access-Client-Secret": CF_ACCESS_CLIENT_SECRET,
      });
      return;
    }
    // Plain HTTP to the local Access stand-in on this machine (dev and e2e only), never a network call.
    // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request
    const res = await fetch("http://127.0.0.1:8788/token");
    await use({ "Cf-Access-Jwt-Assertion": await res.text() });
  },
});
