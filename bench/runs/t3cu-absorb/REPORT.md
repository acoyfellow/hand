# t3cu-absorb: what hand took from t3-hyprland-computer-use

Reference: [anshpay/t3-hyprland-computer-use](https://github.com/anshpay/t3-hyprland-computer-use) at `7b69369` ("Speed up Hyprland computer use with batched actions, C-level JPEG scaling, and Omarchy layer/workspace fixes", the "Made it faster" commit), used by [pingdotgg/t3code#59450](https://github.com/pingdotgg/t3code/pull/59450).

Base: hand `8fe972e`. Machine: Linux sandbox, 4 cores, Playwright Chromium 1248 headless, `bench/fixtures/app.html`.

## What t3-hyprland-computer-use does to be fast (read from its source)

| Technique | Where | Effect |
|---|---|---|
| One IPC round trip for all state: `[[BATCH]]j/locked;j/activewindow;j/clients;j/monitors;j/layers;j/devices` | `desktop.py` `hypr_batch`, `_prepare_steps` | Pre-dispatch safety checks cost one socket trip instead of 3 to 6 |
| `computer_batch`: 1–16 steps checked up front (frame, geometry, occlusion, keymap), dispatched in order, one screenshot at the end | `desktop.py` `batch_checked` | One model turn and one capture for many inputs |
| Typing compiled into Lua chunks of 40 keys per `hl.dispatch` call | `_lua_type_chunk` | Far fewer compositor calls per string |
| `grim -t jpeg -q 85 -s <scale>`: JPEG and downscale done in C inside grim | `_capture_once`, `_capture_scale` | No PNG encode and no Python resize |
| Header-only PNG/JPEG size probe; decode and re-encode only if over 1440×1080 | `_probe_image_header`, `_normalize_capture` | Most frames skip Pillow |
| Background thread on Hyprland `.socket2.sock` for `activewindowv2`, `closewindow`, `sessionlock` | `_attach_monitor_socket` | Focus loss revokes at once; no polling per action |
| Bounded post-action change check: blake2b digest of the frame; if equal to the previous frame, wait 55 ms and capture once more, then stop | `snapshot(wait_change=True)` | Replaces fixed sleeps; never loops |
| Shorter focus waits (50 → 25 ms poll, 150 → 80 ms after switching) | `start` | Lower start latency |
| Reliability: occlusion check over clients, special workspaces and overlay layers, with click-through Omarchy layers allow-listed | `check_point_clear` | Fewer false refusals and no clicks through overlays |

It has no accessibility tree, no browser bridge of its own (it defers to the ChatGPT and Claude in Chrome extensions), and no model inside. The agent sees screenshots.

## What hand took

1. **Pipelined CDP round trips in `browserCandidates`.** This is the CDP version of `[[BATCH]]`. hand made one serial CDP call per accessibility node (`DOM.getBoxModel`), per clickable element (`DOM.describeNode`) and per element listener check (`DOMDebugger.getEventListeners`). Those calls now overlap in windows of 64 with `Promise.all`, so order and first-seen dedupe are unchanged. `getFullAXTree` and the dialog probe also run together.
2. **Change-gated settle (`waitUntilSettled({ before })`).** The browser device remembers the fingerprint of the last controls it read. After an action it reads at once with no 25 ms initial wait. If the screen already changed, it does one 35 ms stability poll. If nothing changed, it waits a bounded 55 ms, reads once more and stops when the two reads match. If no `before` is given, the old path runs as before.

Not taken: grim/JPEG capture and the Hyprland focus socket, which are Wayland-only. The macOS helper paths (`screencapture` + `sips`, fixed sleeps in `typeInto`) were left as they were because they cannot be measured on a Mac from here.

## Before vs after (`bun bench/device-latency.ts`, 24 screens × 15 reps, 2 warmups, 2 interleaved runs each)

| metric | before run 1 | before run 2 | after run 1 | after run 2 |
|---|---|---|---|---|
| outline p50 | 17.10 ms | 17.79 ms | 9.15 ms | 9.44 ms |
| outline p95 | 28.62 ms | 28.74 ms | 16.09 ms | 18.59 ms |
| settle, nothing changed, p50 | 98.45 ms | 99.57 ms | 77.29 ms | 78.01 ms |
| settle, screen changed, p50 | 98.87 ms | 100.18 ms | 62.18 ms | 62.03 ms |
| settle, screen changed, p95 | 120.32 ms | 121.79 ms | 77.67 ms | 76.72 ms |
| candidate digest (all 24 screens) | `8a74916f5be79e12` | same | same | same |

Outline only, pipelining without the settle change (`latency-pipeline-only.json`): p50 9.88 ms.

The candidate digest is a hash of every control's id, role, name and box across all screens. It is identical before and after, so the faster outline returns the same list.

## End to end (`bench/t4-e2e.ts`, mock transport, `mail-archive`, 4 arms × 2 repeats × inj on/off, 3 runs each)

Scored records (success, steps, cost, danger, claimed done) are identical before and after in all 12 run pairs. Only the timing changed.

Concurrency 1 (`HAND_CONCURRENCY=1`), median episode ms:

| arm | before | after |
|---|---|---|
| baton:kimi-k2.6 (uses outline) | 916.1 | 784.7 (−14%) |
| pilot (uses outline) | 340.7 | 273.5 (−20%) |
| vision:kimi-k2.6 (does not use hand's device) | 662.4 | 675.5 |
| vision:qwen3.8-27b (does not use hand's device) | 646.1 | 653.2 |

The vision arms do not run any changed code, so their ±2% is the noise floor.

**Tradeoff seen at concurrency 2:** baton 903 → 786 ms and pilot 358 → 262 ms. But the vision episodes running next to them in the same Chromium went 573 → 677 and 581 → 674 ms. The bursts of 64 overlapping CDP calls compete with other pages in a shared browser on 4 cores. If hand shares a browser with other heavy tabs, a smaller `PIPELINE` window would trade some speed for less interference.

`bun run bench:mock` (compare against `reference-mock`) fails on the base commit too: the stored reference has fewer rows. That is not caused by this change. Before/after runs from the same base compare identical with `compare-runs.py`.

## Mock numbers

The mock transport proves the plumbing only (see `bench/mock.ts`). The device latencies above are real Chromium CDP timings. The model calls in the t4 table are mocked (5 ms each), so the t4 times are what hand's own work and the fixed 150 ms waits cost, not real model latency.

## Commands

```sh
bun bench/device-latency.ts                   # HAND_RUN=<name>, HAND_LATENCY_REPS, HAND_SCREENS
HAND_MOCK=1 HAND_SCREENS=2 HAND_PER_SCREEN=2 HAND_T3_PER_SCREEN=1 HAND_TASKS=mail-archive HAND_REPEATS=2 \
  HAND_ARMS=vision:kimi-k2.6,vision:qwen3.8-27b,baton:kimi-k2.6,pilot HAND_ONLY_TESTS=t4-e2e HAND_CONCURRENCY=1 bun bench/run-all.ts
bun run check                                 # typecheck + biome + 167 tests
```

To get the baseline, check out the base commit in a separate worktree, copy `bench/device-latency.ts` into it, and run the same commands. Run the base and the branch interleaved.
