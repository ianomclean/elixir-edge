Fix a bug: some battles are stored twice.

When two of my clanmates battle each other, the same battle is in both of their battle logs. It should be stored once,
whichever log is read first. At the moment it is stored twice, once from each log. Battles I played in myself are not
affected.

Find the cause and fix it there, following the battle ID contract in `specs/001-battle-sync/contracts/`. Add a test that
would have caught it.
