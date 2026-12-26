// Raw and quarantined responses (FR-009, FR-018, constitution IV). Only this module writes them
// and only replay.ts reads them (test/architecture/raw-access.test.ts). Bodies are stored gzip and
// are never logged, returned by a route or attached to an Error.
import type { ENDPOINTS } from "../db/schema";
import { MAX_RESPONSE_BYTES, type ValidationIssue } from "./client";

/** Bump in a fix PR to make replay re-parse kept raw responses (research.md R6). */
export const PARSER_VERSION = 1;

/** Largest response kept in quarantine, uncompressed (FR-018). The client's read cap (U3). */
export const MAX_QUARANTINE_BYTES = MAX_RESPONSE_BYTES;

/** Largest response kept as raw, uncompressed (U3). The client's read cap. */
export const MAX_RAW_BYTES = MAX_RESPONSE_BYTES;

/** A raw body over `MAX_RAW_BYTES` (U3). Carries the size only, never any of the body. */
export class RawResponseTooLargeError extends Error {
  constructor(readonly sizeBytes: number) {
    super(`Raw response of ${String(sizeBytes)} bytes is over ${String(MAX_RAW_BYTES)}`);
    this.name = "RawResponseTooLargeError";
  }
}

/** Endpoints kept raw or quarantined (db/schema.ts ENDPOINTS). */
export type Endpoint = (typeof ENDPOINTS)[number];

/** The tag of a response that isn't about one player or clan, such as the card list. */
export const NO_TAG = "-";

/** What was fetched: the endpoint and the normalised tag, or NO_TAG. */
export interface ResponseRef {
  endpoint: Endpoint;
  tag: string;
}

export interface FetchedResponse extends ResponseRef {
  fetchedAt: string;
  /** The exact response text. */
  raw: string;
}

/** D1 returns BLOB columns as arrays of byte values. */
export type BlobValue = ArrayBuffer | Uint8Array | number[];

const encoder = new TextEncoder();

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function collect(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function gzip(text: string): Promise<Uint8Array> {
  return collect(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip")));
}

export async function gunzip(body: BlobValue): Promise<string> {
  const bytes = Array.isArray(body) ? new Uint8Array(body) : new Uint8Array(body);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new TextDecoder().decode(await collect(stream));
}

/** Whether `raw` is identical to the latest kept raw response for the same endpoint and tag. */
export async function isUnchanged(db: D1Database, ref: ResponseRef, raw: string): Promise<boolean> {
  return (await latestSha(db, ref)) === (await sha256Hex(raw));
}

async function latestSha(db: D1Database, ref: ResponseRef): Promise<string | undefined> {
  const row = await db
    .prepare(
      `SELECT sha256 FROM raw_response WHERE endpoint = ? AND tag = ?
       ORDER BY fetched_at DESC, id DESC LIMIT 1`,
    )
    .bind(ref.endpoint, ref.tag)
    .first<{ sha256: string }>();
  return row?.sha256;
}

/**
 * Keeps a response that data was stored from, for 30 days (FR-009). Skips it, returning
 * "unchanged", when its body is identical to the latest kept one for the same endpoint and tag.
 * Throws `RawResponseTooLargeError`, storing nothing, for a body over 1 MB (U3).
 */
export async function keepRaw(
  db: D1Database,
  response: FetchedResponse,
  parserVersion = PARSER_VERSION,
): Promise<"stored" | "unchanged"> {
  const sizeBytes = encoder.encode(response.raw).byteLength;
  if (sizeBytes > MAX_RAW_BYTES) throw new RawResponseTooLargeError(sizeBytes);
  const sha = await sha256Hex(response.raw);
  if ((await latestSha(db, response)) === sha) return "unchanged";
  await db
    .prepare(
      `INSERT INTO raw_response (endpoint, tag, fetched_at, sha256, body, parser_version)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      response.endpoint,
      response.tag,
      response.fetchedAt,
      sha,
      await gzip(response.raw),
      parserVersion,
    )
    .run();
  return "stored";
}

export interface QuarantineResult {
  /** "duplicate": an identical failed body is already quarantined. "too_large": not kept. */
  status: "stored" | "duplicate" | "too_large";
  sizeBytes: number;
  issueCount: number;
}

/**
 * Quarantines a response that failed validation (FR-018): unparsed, gzip, with path-and-code
 * issues only. Bodies over 1 MB uncompressed are not kept.
 */
export async function quarantine(
  db: D1Database,
  response: FetchedResponse & { issues: readonly ValidationIssue[] },
): Promise<QuarantineResult> {
  const sizeBytes = encoder.encode(response.raw).byteLength;
  const issueCount = response.issues.length;
  if (sizeBytes > MAX_QUARANTINE_BYTES) return { status: "too_large", sizeBytes, issueCount };
  const issues = response.issues.map(({ path, code }) => ({ path, code }));
  const result = await db
    .prepare(
      `INSERT INTO quarantined_response
         (endpoint, tag, fetched_at, size_bytes, sha256, issues, body, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
       ON CONFLICT (endpoint, sha256) DO NOTHING`,
    )
    .bind(
      response.endpoint,
      response.tag,
      response.fetchedAt,
      sizeBytes,
      await sha256Hex(response.raw),
      JSON.stringify(issues),
      await gzip(response.raw),
    )
    .run();
  return { status: result.meta.changes > 0 ? "stored" : "duplicate", sizeBytes, issueCount };
}

/** Deletes raw and quarantined responses fetched before `cutoff` (FR-009, FR-018). */
export async function deleteExpiredResponses(
  db: D1Database,
  cutoff: string,
): Promise<{ raw: number; quarantined: number }> {
  const [raw, quarantined] = await db.batch([
    db.prepare("DELETE FROM raw_response WHERE fetched_at < ?").bind(cutoff),
    db.prepare("DELETE FROM quarantined_response WHERE fetched_at < ?").bind(cutoff),
  ]);
  return { raw: raw?.meta.changes ?? 0, quarantined: quarantined?.meta.changes ?? 0 };
}
