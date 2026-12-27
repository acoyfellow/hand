# hand on web apps it was not tuned on

A planner model gets one plain request and hand's MCP tools, and has to finish the job in a web app
hand was not built or tuned against. The app's own saved state decides success.

**We wrote none of the apps or tasks.** They come from [REAL v1](https://github.com/agi-inc/agisdk)
(AGI Inc., Apache-2.0, commit `97a245d`): public copies of well-known sites at
`evals-<app>.vercel.app`. Goals and checks in `tasks.json` are copied word for word. We wrote the
choice of tasks, the scripted solutions, the hand adapter and the runner.

## Choosing tasks (fixed before any model run)

- Only tasks where every published check is a `jmespath` query on the app's final state. No model judges anything.
- Apps were split into dev and held-out by the sha256 of the app id. Within an app, tasks are taken in
  order of the sha256 of the task id, up to three.
- A task is left out only if its check cannot be passed, or not always, by doing the task:

| Left out | Why |
| --- | --- |
| all of omnizon | the site was taken down (DMCA notice) |
| fly-unified-4, -5, -2 | the card in the task has expired since it was written; -4 was tried and the site refuses it |
| fly-unified-9 | asks for a 10:00 flight; the site lists 8:13, 8:55 and 11:56 |
| opendining-3, -4 | after searching for another date, every time slot still links to July 18; the restaurant page shows no way to book |
| gocalendar-7 | the goal says July 19, the check wants July 18 |
| networkin-6 | says "a random person", but the check wants one particular person |

That leaves 27 tasks: 12 dev (fly-unified, zilloft, gocalendar, opendining, staynb) and 15 held-out
(udriver, dashdish, gomail, topwork, networkin). fly-unified has only one, zilloft two.

`bun lab/real/prove.ts` opens every task, runs its checks, does the task with a script, and runs the checks
again. All 27 fail before and pass after (`proof.json`). It calls no model.

Some published checks are looser than the goal: staynb-6 does not check the length of the stay, gomail-5
the send time, zilloft-6 the city or day, topwork the budget. A pass means "the published checks
pass", not "every word was followed".

## Pass rule

- An episode passes when every published check for its task equals its expected value in the state the
  app reports at `/finish`, read after the planner stops. What the planner says is never used.
- Saying done without passing is a false done, counted separately.
- Running out of turns (40), stopping without a tool call and errors are all failures.
- An episode cut off by the spend stop is not scored. It is listed as not run.
- Results are averages over repeats, for each planner, with dev and held-out apart. Held-out is the headline.
- A change to hand is kept only if, run side by side with the old code, it raises average success on dev
  and does not lower it on held-out or raise false dones. Held-out traces are not read to design changes.

## What the planner gets

hand's real `outline`, `act`, `type`, `key`, `set_value` and `look`, with the descriptions and dispatch in
`src/mcp.ts`, plus `done`. Differences from the Mac server:

- The `app` argument is filled in. `key` has its own description, and cmd+[ (back) and cmd+w (close tab) are done by the harness.
- `check`, `read`, `expect`, `select_text` and `pointer` are left out because the browser device has no support for them; `steps`, `menu`, `apps`, `activate` and `clipboard` need the Mac helper.
- When a link opens a new tab the harness moves hand to it and says so. hand does not follow tabs by itself.
- Only the two newest outlines stay in the conversation, to keep the cost down.

A tool call that has not answered in 90 seconds is returned to the planner as an error. A planner the gateway
refuses is listed as not run.

### Changes after the first smoke run

`real-smoke-1` ran at commit `660f952`. It showed three faults in our harness, fixed before any run that counts:

- New tabs were noticed one step late, so the planner was told "No change" after opening a stay. This made staynb harder than it is.
- One staynb-2 episode stopped answering for over four minutes in the browser step and was killed; there was no limit on a tool call.
- gemini-4-neon was refused (403) by the gateway and was scored as 12 failures. Those are not results.

We also found a mistake in our task choice. udriver-10 (a hard task) had been left out as impossible, with
udriver-1 (an easy one) in its place. It can be done, so it is back and udriver-1 is out. This was fixed before any
planner had seen a held-out task. The other tasks, the checks, the pass rule, the turn limit and hand did not change.

## Spend stop

`spend.ts` wraps every model request, retries included. It sets aside the most a request could
cost before sending it and refuses the first one that could pass `HAND_MAX_USD`. A request that dies without
a usage report counts at that maximum. The ledger is on disk, so restarting with the same `HAND_RUN` keeps the
total and skips finished episodes. Prices are the list prices in `lab/desk/models.ts` and `src/`.

Every episode is written to disk as it ends and every model call as it returns, so after a restart the same command
carries on. Only episodes that were still open are run again. A line cut off by the restart is skipped, and in the
ledger it counts as $0.10. No new episode starts with less than 12 GiB of disk free (`HAND_MIN_FREE_GB`).
