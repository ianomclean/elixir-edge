import type { MiddlewareHandler } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { PICTURE_ORIGIN } from "./cards/pictures";

// Response security headers (OWASP ASVS L2). Applied to every response, including rejections
// and static assets. The web build has no inline scripts or styles, so the CSP needs no nonces.
const headers = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    baseUri: ["'none'"],
    connectSrc: ["'self'"],
    fontSrc: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
    // The only outside host: the game's own card pictures (specs/006-deck-doctor-v2 FR-005).
    imgSrc: ["'self'", "data:", PICTURE_ORIGIN],
    manifestSrc: ["'self'"],
    objectSrc: ["'none'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'"],
    workerSrc: ["'self'"],
    upgradeInsecureRequests: [],
  },
  strictTransportSecurity: "max-age=31536000; includeSubDomains",
  xFrameOptions: "DENY",
  referrerPolicy: "no-referrer",
  crossOriginOpenerPolicy: "same-origin",
  crossOriginResourcePolicy: "same-origin",
  permissionsPolicy: {
    camera: [],
    microphone: [],
    geolocation: [],
    payment: [],
    usb: [],
  },
});

export const securityHeaders: MiddlewareHandler = headers;

/** API responses are private and live: browsers and proxies must not store them. */
export const noStore: MiddlewareHandler = async (c, next) => {
  await next();
  c.res.headers.set("Cache-Control", "no-store");
};
