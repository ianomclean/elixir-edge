import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import {
  deleteExpiredResponses,
  gunzip,
  gzip,
  isUnchanged,
  keepRaw,
  MAX_QUARANTINE_BYTES,
  MAX_RAW_BYTES,
  PARSER_VERSION,
  quarantine,
  RawResponseTooLargeError,
  sha256Hex,
} from "../../src/ingest/raw-store";
import invalidLogText from "../fixtures/battlelog-invalid.json?raw";
import battlelogText from "../fixtures/battlelog.json?raw";

const ref = { endpoint: "battlelog", tag: "#PQL00000" } as const;
const T1 = "2026-12-10T12:00:00.000Z";
const T2 = "2026-12-10T12:15:00.000Z";
const issues = [{ path: [2, "battleTime"], code: "invalid_type" }];

interface RawRow {
  endpoint: string;
  tag: string;
  fetched_at: string;
  sha256: string;
  body: number[];
  parser_version: number;
}

async function rawRows(): Promise<RawRow[]> {
  const { results } = await env.DB.prepare("SELECT * FROM raw_response ORDER BY id").all<RawRow>();
  return results;
}

async function quarantined() {
  const { results } = await env.DB.prepare("SELECT * FROM quarantined_response ORDER BY id").all<{
    endpoint: string;
    tag: string;
    fetched_at: string;
    size_bytes: number;
    sha256: string;
    issues: string;
    body: number[];
    status: string;
    replayed_at: string | null;
  }>();
  return results;
}

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM raw_response"),
    env.DB.prepare("DELETE FROM quarantined_response"),
  ]);
});

describe("sha256Hex and gzip", () => {
  it("hashes text as lowercase hex SHA-256", async () => {
    // SHA-256("abc"), FIPS 180-2 test vector.
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("round-trips a response body through gzip, and compresses it", async () => {
    const packed = await gzip(battlelogText);
    expect(packed.byteLength).toBeLessThan(battlelogText.length / 4);
    expect(await gunzip(packed)).toBe(battlelogText);
    expect(await gunzip(Array.from(packed))).toBe(battlelogText);
  });
});

describe("keepRaw", () => {
  it("keeps a body of exactly 1 MB and refuses a larger one, storing nothing (U3)", async () => {
    expect(MAX_RAW_BYTES).toBe(1_048_576);
    const limit = "x".repeat(1_048_576);
    expect(await keepRaw(env.DB, { ...ref, fetchedAt: T1, raw: limit })).toBe("stored");
    const over = keepRaw(env.DB, { ...ref, fetchedAt: T2, raw: `${limit}y` });
    await expect(over).rejects.toBeInstanceOf(RawResponseTooLargeError);
    const multiByte = keepRaw(env.DB, { ...ref, fetchedAt: T2, raw: "é".repeat(524_289) });
    await expect(multiByte).rejects.toBeInstanceOf(RawResponseTooLargeError);
    const err = await keepRaw(env.DB, { ...ref, fetchedAt: T2, raw: `${limit}y` }).catch(
      (e: unknown) => e,
    );
    expect((err as Error).message).not.toContain("xxxx");
    const rows = await env.DB.prepare("SELECT COUNT(*) AS n FROM raw_response").first<{
      n: number;
    }>();
    expect(rows?.n).toBe(1);
  });

  it("keeps the exact body, gzip, with its endpoint, tag, fetch time and parser version", async () => {
    expect(await keepRaw(env.DB, { ...ref, fetchedAt: T1, raw: battlelogText })).toBe("stored");
    const [row] = await rawRows();
    expect(row).toMatchObject({
      endpoint: "battlelog",
      tag: "#PQL00000",
      fetched_at: T1,
      sha256: await sha256Hex(battlelogText),
      parser_version: PARSER_VERSION,
    });
    expect(PARSER_VERSION).toBe(1);
    expect(await gunzip(row?.body ?? [])).toBe(battlelogText);
  });

  it("skips a body identical to the latest one for the same endpoint and tag", async () => {
    await keepRaw(env.DB, { ...ref, fetchedAt: T1, raw: battlelogText });
    expect(await isUnchanged(env.DB, ref, battlelogText)).toBe(true);
    expect(await keepRaw(env.DB, { ...ref, fetchedAt: T2, raw: battlelogText })).toBe("unchanged");
    expect(await rawRows()).toHaveLength(1);
  });

  it("keeps a changed body, and compares only with the latest for that endpoint and tag", async () => {
    await keepRaw(env.DB, { ...ref, fetchedAt: T1, raw: battlelogText });
    expect(await isUnchanged(env.DB, ref, "[]")).toBe(false);
    expect(await keepRaw(env.DB, { ...ref, fetchedAt: T2, raw: "[]" })).toBe("stored");
    // The first body again, now older than the latest: kept again.
    expect(
      await keepRaw(env.DB, { ...ref, fetchedAt: "2026-12-10T12:30:00.000Z", raw: battlelogText }),
    ).toBe("stored");
    expect(await isUnchanged(env.DB, { endpoint: "player", tag: ref.tag }, battlelogText)).toBe(
      false,
    );
    expect(await rawRows()).toHaveLength(3);
  });
});

describe("quarantine", () => {
  it("stores the unparsed body with {path, code} issues and status pending", async () => {
    const result = await quarantine(env.DB, { ...ref, fetchedAt: T1, raw: invalidLogText, issues });
    expect(result).toEqual({
      status: "stored",
      sizeBytes: new TextEncoder().encode(invalidLogText).byteLength,
      issueCount: 1,
    });
    const [row] = await quarantined();
    expect(row).toMatchObject({
      endpoint: "battlelog",
      tag: "#PQL00000",
      fetched_at: T1,
      status: "pending",
      replayed_at: null,
    });
    expect(JSON.parse(row?.issues ?? "")).toEqual(issues);
    expect(await gunzip(row?.body ?? [])).toBe(invalidLogText);
  });

  it("drops anything but path and code from issues", async () => {
    const noisy = [
      { path: ["name"], code: "invalid_type", message: "Test Player 001", input: "x" },
    ];
    await quarantine(env.DB, { ...ref, fetchedAt: T1, raw: "{}", issues: noisy });
    const [row] = await quarantined();
    expect(JSON.parse(row?.issues ?? "")).toEqual([{ path: ["name"], code: "invalid_type" }]);
  });

  it("stores a repeated identical failure once", async () => {
    await quarantine(env.DB, { ...ref, fetchedAt: T1, raw: invalidLogText, issues });
    const again = await quarantine(env.DB, { ...ref, fetchedAt: T2, raw: invalidLogText, issues });
    expect(again.status).toBe("duplicate");
    expect(await quarantined()).toHaveLength(1);
  });

  it("keeps a body of exactly 1 MB (1,048,576 bytes) and refuses 1,048,577", async () => {
    expect(MAX_QUARANTINE_BYTES).toBe(1_048_576);
    const limit = "x".repeat(1_048_576);
    const kept = await quarantine(env.DB, { ...ref, fetchedAt: T1, raw: limit, issues });
    expect(kept).toMatchObject({ status: "stored", sizeBytes: 1_048_576 });
    const over = await quarantine(env.DB, { ...ref, fetchedAt: T2, raw: `${limit}y`, issues });
    expect(over).toEqual({ status: "too_large", sizeBytes: 1_048_577, issueCount: 1 });
    expect(await quarantined()).toHaveLength(1);
  });

  it("measures size in UTF-8 bytes, not characters", async () => {
    const multiByte = "é".repeat(524_289); // 1,048,578 bytes
    const result = await quarantine(env.DB, { ...ref, fetchedAt: T1, raw: multiByte, issues });
    expect(result.status).toBe("too_large");
  });
});

describe("deleteExpiredResponses", () => {
  it("deletes raw and quarantined responses fetched before the cutoff, in any status", async () => {
    const cutoff = "2026-11-10T12:00:00.000Z";
    await keepRaw(env.DB, { ...ref, fetchedAt: "2026-11-09T12:00:00.000Z", raw: "[1]" });
    await keepRaw(env.DB, { ...ref, fetchedAt: "2026-11-11T12:00:00.000Z", raw: "[2]" });
    await quarantine(env.DB, { ...ref, fetchedAt: "2026-11-09T12:00:00.000Z", raw: "a", issues });
    await quarantine(env.DB, { ...ref, fetchedAt: "2026-11-11T12:00:00.000Z", raw: "b", issues });
    await env.DB.prepare("UPDATE quarantined_response SET status = 'replayed'").run();

    expect(await deleteExpiredResponses(env.DB, cutoff)).toEqual({ raw: 1, quarantined: 1 });
    expect((await rawRows()).map((r) => r.fetched_at)).toEqual(["2026-11-11T12:00:00.000Z"]);
    expect((await quarantined()).map((r) => r.fetched_at)).toEqual(["2026-11-11T12:00:00.000Z"]);
  });
});
