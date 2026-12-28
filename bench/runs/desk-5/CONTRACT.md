# desk-5 contract

Written before any desk-5 episode. Later changes go in a dated addendum at the end.

## Question

Desk-3 found hand weak on native Mac apps: 9 of 20. With hand's current code and current models, how many of the same 20 tasks does it finish?

## Setup

- hand only, code at `3bc68fd` plus this runner. Rivals are not rerun.
- A rebuilt macOS 26.6.2 virtual machine named sandbox-1. The original machine and its snapshot no longer exist.
- One disk snapshot after setup. Each full pass starts from a copy of it.
- The 20 native tasks in `lab/desk/native-tasks.ts`, unchanged, in file order.
- `bun lab/desk/validate.ts` must show all 20 checks behaving before scoring.

## Passes

1. All 20 tasks with `deepseek-v4.1-flash` (upstream `deepseek-v4.1-flash-1214`) as the planner.
2. All 20 tasks with `gemini-4-neon` as the planner.
3. Tasks that failed in pass 1, retried once with `gpt-6.3-astra`, then any still failing with `claude-opus-5-6`. Reported separately and never added to the score of pass 1 or 2.

Desk-3's limits apply: 30 turns and 4 minutes per task, one scored attempt.

## Scoring

- A task passes only when its check passes on real app state after hand stops.
- False done: hand said it was finished and the check failed.
- An episode is void only when the harness itself throws, for example when a model call or SSH fails. It is kept in the file and tried once more. A second void counts as not finished.
- Smoke runs go to `smoke.jsonl` and are never scored.
- The run stops at $10.

## Limits on what this can show

- The machine, hand's code and the planner all changed since desk-3, so a higher score cannot be credited to hand's code alone.
- These tasks were used while fixing hand. This is a regression check, not a test on unseen tasks.
- No comparison with rivals can be drawn from it.

## Addendum, 2026-12-27, before any episode

- The code under test is `main` at `bfd4396`, not `3bc68fd`. It adds the check that refuses an old id when it may now be another control of the same name.
- That check has only been tested against a simulated Mac app. This run also counts how often hand refuses an id as stale, and in which tasks.

## Second addendum, 2026-12-27, before any episode

- The code under test is now `main` at `8c48f11`, not `bfd4396`. Most of what it adds is for browsers: replies name new controls with their ids.

## Third addendum, 2026-12-28, before any episode

- The code under test is now `main` at `2485f37`, the same `src/` as `release` `b8002ea`. The browser reply change in `8c48f11` was taken out.

## Fourth addendum, 2026-12-28, before any episode

- The code under test is now `main` at `ab83408`, the same `src/` as `release` `266ee54`. It asks about paying and about access as two questions, so notification prompts no longer count as payments.
