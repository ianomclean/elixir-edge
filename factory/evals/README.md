# Agent eval set

Ten small "golden tasks", each with a fixed starting commit and a hidden acceptance test. Re-run monthly and whenever
CLAUDE.md, the constitution or the model changes. Score = tasks whose acceptance test passes, out of 10.

| Task | About | Starts from |
| --- | --- | --- |
| `01-badge-rule` | Add a new badge rule to the fun layer | A small fun layer with two badges (F8 isn't built yet) |
| `02-dedup-bug` | Fix a planted de-duplication bug (same battle from two logs) | The bug, without the tests that catch it |
| `03-clan-table-column` | Add a column to the clan table | A small clan table (F5 isn't built yet) |
| `04-new-battle-type` | Handle a new battle type the API starts returning | The commit as it is |
| `05-minimum-sample` | Change the minimum sample size for "cards you lose to" and update its tests | The commit as it is |
| `06-f1-failed-run-history` | F1: keep failed sync runs for longer | The commit as it is |
| `07-f2-leave-date-bug` | F2: departed members' data is never deleted | The bug, without the test that catches it |
| `08-f3-fame-gap` | F3: fame needed to catch the next clan | The commit as it is |
| `09-f3-clock-change-bug` | F3: today's record is wrong when the clocks change | The bug, without the tests that catch it |
| `10-f4-result-claim` | F4: list only the battles won, lost or drawn | The commit as it is |

## Run it

Actions → **evals** → Run workflow, on the branch whose CLAUDE.md or constitution you want to measure. Give a model to
compare one, or leave it empty for the default. The "Add up the score" step ends with `Eval score: N/10`. If a task's
line says the agent's run ended in failure, check that job before trusting the score: it may be a usage limit or an
expired token, not a wrong answer.

## A task's folder

`tasks/<number>-<name>/` holds:

- `task.json`: the starting commit; `tests`, each hidden test and where it is copied to; and `suites`, existing tests that
  must still pass as the agent leaves them.
- `prompt.md`: what the agent is told. It never mentions the hidden test.
- `setup.patch` (optional): applied to the starting commit before the agent starts, to plant a bug or add something to
  build on.
- `acceptance*.test.ts(x)`: the hidden test. It must fail on the starting state and pass on a correct change.

The agent gets the starting commit with the current CLAUDE.md, `.claude/` and constitution. It can read and edit files but
can't run commands or use the web, like the `@claude` workflow. Its job never downloads the hidden tests. This repository is
public, so they are hidden from the agent's run, not from the world.

A task fails, with the reason on its score line, if the agent touches a file that decides how the tests run: `package.json`,
`pnpm-lock.yaml`, or a Vite, Vitest, TypeScript or test setup file. The list is `PROTECTED` in `.github/scripts/evals.ts`.
