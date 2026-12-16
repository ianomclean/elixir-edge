# Contract: keyed battle ID (FR-005, FR-016, FR-019)

```text
battle_id = lowercase_hex( HMAC-SHA-256( key, message ) )
key       = UTF-8 bytes of the Worker secret BATTLE_ID_KEY
message   = "v1|" + battleTimeIso + "|" + join(",", sort(normaliseTag(t) for every player in team and opponent))
```

- `battleTimeIso`: API `20261204T093732.819Z` → `2026-12-04T09:37:32.819Z`.
- `normaliseTag`: the existing `src/ingest/client.ts` function (trim, uppercase, letter O → zero, leading `#`).
- Sort: ascending by UTF-16 code unit (`Array.prototype.sort()` default), so it is independent of side and order.
- 1v1: 2 tags; 2v2: 4 tags.

## Properties (each is a test)

1. Same battle from the owner's log and from the opponent's log (sides swapped) → same ID.
2. Tag order within a side and lowercase/letter-O variants → same ID.
3. Plain `SHA-256(message)` and HMAC with any other key → different ID (US1 scenario 11).
4. Missing or empty `BATTLE_ID_KEY` → `MissingBattleIdKeyError`, nothing stored.
5. The key never appears in the ID input, logs or errors (US1 scenario 12).

## Test vector

Tests use the synthetic key `test-battle-id-key-not-a-secret`, set as a miniflare binding in
`apps/api/vitest.config.ts`. The vector (`message`, expected hex) is computed once with Node's `crypto.createHmac` and
recorded in `apps/api/test/battles/battle-id.test.ts`; it is not derived from the implementation under test.

## Key recovery (not built in F1)

Replace the secret, then a one-off job recomputes IDs of battles whose non-owner tags are still present. The `v1|`
prefix stays; battles older than 90 days keep their old IDs (spec edge cases).
