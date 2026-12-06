import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

/** Every request carries a token from the local Access stand-in, as Access would add it. */
export const test = base.extend({
  extraHTTPHeaders: async ({}, use) => {
    const res = await fetch("http://127.0.0.1:8788/token");
    await use({ "Cf-Access-Jwt-Assertion": await res.text() });
  },
});
