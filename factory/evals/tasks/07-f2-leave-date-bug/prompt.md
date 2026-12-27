Fix a bug: the data of players who left the clan is never deleted.

It should go 90 days after they leave. But players who left more than 90 days ago still have their member record,
snapshots and battles. The clan sync's run records also look wrong: `members_left` counts the same people in every run,
not only in the run where they left.

Find the cause and fix it there. Add a test that would have caught it.
