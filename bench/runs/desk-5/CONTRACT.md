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

## Fifth addendum, 2026-12-28, after setup and before any episode

- hand runs headed (`HAND_HEADED=1`), as in the README quickstart. Desk-3 also pressed keys in every kind of task. Model answers are not cached (`HAND_SKIP_CACHE=1`).
- hand takes pictures with `screencapture` on the machine it runs on. Here that is the owner's Mac, not the test Mac, so `lab/desk/remote-bin/screencapture` takes them on the test Mac instead and fails if it cannot. Whether desk-3 had the same mix-up was not checked.
- The test Mac runs without a window, at a fixed 1280x800.
- First-launch screens in Notes, Reminders and Chrome were closed, and Workbench was installed from Chrome, before the snapshot.
- All 20 checks behaved in `validate.ts` before the snapshot.

## Sixth addendum, 2026-12-28, after practice and before any scored episode

- Practice found a bug in the code under test. On this macOS 26.6.2 machine the Dock owns an invisible full-screen window above every app. The off-target check added in `ca1801f` (2026-12-15) takes it for another app covering the target, so every mouse click aimed at an app is refused.
- Passes 1 and 2 still run on `ab83408` unchanged, bug included. That is what `release` does here.
- The bug is then fixed and passes 1 and 2 are repeated from the same snapshot as run `desk-5-fix`. It is reported beside the first result, never in place of it.
- Pass 3, the stronger models, runs on the fixed code only, on the tasks its DeepSeek pass failed.
- The $10 stop covers everything together. The runner counts one run folder at a time, so the total is checked by hand before each pass.
- `smoke-overlap-void.jsonl` is void: two practice runs were driving the machine at once by mistake. It cost $0.098.

## Seventh addendum, 2026-12-28, during pass 1, after 9 tasks

- While an autocorrect bubble is open, Notes answers no script question about notes. That hung the check for `notes-create` and then the setup of `notes-edit`, and stopped the run.
- The note was on screen and complete. After Escape closed the bubble, the unchanged check passed, so that row is regraded and marked `regraded`.
- The runner now asks Notes and Reminders a question with a 10 second limit before setup and before each check. Only if the app hangs does it press Escape, and the row then records `unstuck`.
- Desk-3 did not guard against this. Its Notes results for every entrant may have been affected.
- The first version of that guard hung too, because `activate` is itself a script request. It stopped the run after `notes-edit` and lost that row, so the episode is void and is tried once more, as the scoring rules say. The guard now uses `open -a`, and a guard failure voids the row instead of losing it.

## Eighth addendum, 2026-12-28, after passes 1 and 2 and their desk-5-fix repeats

- Results so far: DeepSeek 15 then 18 of 20, Neon 17 then 19 of 20. Only the click check in the helper changed between them.
- A second bug showed up in the traces: hand sent a confirm action instead of pressing Return, and Go to Folder ignores it. Run `desk-5-fix2` repeats both passes with both fixes. These tasks were used to find the bugs, so fix2 shows that nothing broke, not that hand does better on new tasks.
- Pass 3 uses the desk-5-fix helper, as planned.
