import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

/** Every request carries a token from the local Access stand-in, as Access would add it. */
export const test = base.extend({
  extraHTTPHeaders: async ({}, use) => {
    // Plain HTTP to the local Access stand-in on this machine (dev and e2e only), never a network call.
    // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request
    const res = await fetch("http://127.0.0.1:8788/token");
    await use({ "Cf-Access-Jwt-Assertion": await res.text() });
  },
});
