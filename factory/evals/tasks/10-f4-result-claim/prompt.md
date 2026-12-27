Let the deck doctor list only the battles I won, lost or drew.

The page `/deck-doctor/battles?claim=…` lists the battles behind a claim. Add three claims: `result:win`, `result:loss` and
`result:draw`.

- They cover the same battles as the `battles` claim, with only that result. With a deck given, only that deck's.
- Any other value, such as `result:x` or `result` alone, is refused like other claims that don't exist.
- The page's titles for them are "Battles you won", "Battles you lost" and "Battles you drew".

Add tests. Don't add links to them from other panels yet.
