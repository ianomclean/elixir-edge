import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkLicences, isAllowed, type LicenceConfig } from "./licences.ts";

const config: LicenceConfig = {
  allowed: ["MIT", "Apache-2.0", "ISC", "BSD-3-Clause"],
  exceptions: { "@img/sharp-libvips-*": "native image library used only by dev tooling" },
};

describe("isAllowed", () => {
  it("accepts an allowed licence and rejects others", () => {
    assert.equal(isAllowed("MIT", config.allowed), true);
    assert.equal(isAllowed("GPL-3.0-only", config.allowed), false);
    assert.equal(isAllowed("Unknown", config.allowed), false);
  });

  it("accepts an OR expression if any choice is allowed", () => {
    assert.equal(isAllowed("(MIT OR GPL-3.0-only)", config.allowed), true);
    assert.equal(isAllowed("GPL-2.0-only OR GPL-3.0-only", config.allowed), false);
  });

  it("needs every part of an AND expression to be allowed", () => {
    assert.equal(isAllowed("MIT AND ISC", config.allowed), true);
    assert.equal(isAllowed("MIT AND GPL-3.0-only", config.allowed), false);
  });
});

describe("checkLicences", () => {
  it("passes when every package is allowed", () => {
    const report = { MIT: [{ name: "a", versions: ["1.0.0"] }], ISC: [{ name: "b" }] };
    assert.deepEqual(checkLicences(report, config), []);
  });

  it("lists each package whose licence is not allowed", () => {
    const report = {
      MIT: [{ name: "a" }],
      "GPL-3.0-only": [{ name: "copyleft", versions: ["2.1.0"] }],
      Unknown: [{ name: "mystery" }],
    };
    assert.deepEqual(checkLicences(report, config), [
      "copyleft@2.1.0: GPL-3.0-only",
      "mystery: Unknown",
    ]);
  });

  it("allows a package named in the exceptions, by glob", () => {
    const report = { "LGPL-3.0-or-later": [{ name: "@img/sharp-libvips-linux-x64" }] };
    assert.deepEqual(checkLicences(report, config), []);
  });
});
