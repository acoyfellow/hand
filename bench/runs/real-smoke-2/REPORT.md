# Smoke run: hand on web apps it was not tuned on

One repeat, dev tasks only, planner deepseek-v4.1-flash. This is a cost and plumbing check, not a result:
one run per task is noise.

**3 of 12 passed. False "done" claims: 0 of 1 done claims.** Ten of twelve episodes used all 40 turns, including one that passed.

| Task | Result | Ended | Turns | Cost | Run |
| --- | --- | --- | --- | --- | --- |
| gocalendar-4 | pass | stopped without calling done | 22 | $0.0243 | smoke-1 |
| gocalendar-3 | pass | done | 12 | $0.0140 | smoke-1 |
| gocalendar-1 | fail | turn limit | 40 | $0.0810 | smoke-1 |
| zilloft-3 | fail | turn limit | 40 | $0.0482 | smoke-1 |
| zilloft-6 | fail | turn limit | 40 | $0.0473 | smoke-1 |
| fly-unified-6 | fail | turn limit | 40 | $0.0660 | smoke-1 |
| opendining-10 | fail | turn limit | 40 | $0.0406 | smoke-1 |
| opendining-8 | fail | turn limit | 40 | $0.0876 | smoke-1 |
| opendining-5 | fail | turn limit | 40 | $0.0779 | smoke-1 |
| staynb-2 | pass | turn limit | 40 | $0.0528 | smoke-2 |
| staynb-6 | fail | turn limit | 40 | $0.0459 | smoke-2 |
| staynb-8 | fail | turn limit | 40 | $0.0459 | smoke-2 |

Mean $0.0526 a task, highest $0.0876.

- The staynb tasks were run again in smoke-2 after a harness fix (see `lab/real/README.md`). In smoke-1 staynb-6 and
  staynb-8 also failed, and staynb-2 hung and was killed. We did not find what it hung on.
- gemini-4-neon was not measured: the gateway answered 403 to every call. `real-smoke-1/real.jsonl` marks those
  12 episodes as failures; they are not results.
- No held-out task was run.
- Spend: $0.005 on the spend stop test, $0.619 on smoke-1 with one small debugging script, $0.145 on smoke-2. Total $0.769.

Spend stop test (`real-halt-1`): cap $0.01, two planners, two tasks. It halted at $0.0053, because the next call could
have cost up to $0.0030 on top of calls already in flight. Exit code 3, all four episodes listed as not run.
