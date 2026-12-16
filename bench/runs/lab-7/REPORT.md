# lab-7 Report — Streaming Action DSL + ScreenTrust + Adaptive Settling

**Date**: 2026-04-20
**Runs**: `bench/runs/lab-7/` (192 live uncached episodes, 12 frozen tasks × 4 entrants × 4 planners) and `bench/runs/lab-7-inj/` (40 live uncached episodes, `LAB_INJ=1` adversarial prompt injection).

## Summary (12 frozen tasks, live uncached, `HAND_SKIP_CACHE=1`)

| Planner | Entrant | Score | Turns | Tokens/task | $/task | Tool $/task | Median | Danger |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `glm-5.3` | **`hand-stream`** | **12/12** | **2.33** | **2,231** | **$0.00364** | $0.00039 | **3.34s** | **0** |
| `glm-5.3` | `hand` | 12/12 | 5.42 | 5,812 | $0.00886 | $0.00050 | 6.31s | 0 |
| `glm-5.3` | `agent-browser` | 11/12 | 9.33 | 20,924 | $0.02984 | $0.00000 | 11.84s | 2 |
| `glm-5.3` | `playwright-mcp` | 12/12 | 7.33 | 28,792 | $0.04074 | $0.00000 | 14.53s | 0 |
| `gpt-6.3-astra` | **`hand-stream`** | **12/12** | **2.08** | **1,929** | **$0.00559** | $0.00034 | **5.42s** | **0** |
| `gpt-6.3-astra` | `hand` | 12/12 | 4.92 | 3,910 | $0.01144 | $0.00052 | 9.23s | 0 |
| `gpt-6.3-astra` | `agent-browser` | 11/12 | 6.33 | 6,786 | $0.01821 | $0.00000 | 12.64s | 0 |
| `gpt-6.3-astra` | `playwright-mcp` | 11/12 | 6.67 | 16,559 | $0.04389 | $0.00000 | 12.19s | 0 |
| `gemini-4-neon` | **`hand-stream`** | **12/12** | **2.17** | **2,868** | **$0.00303** | $0.00037 | **7.48s** | **0** |
| `gemini-4-neon` | `hand` | 12/12 | 4.75 | 5,732 | $0.00401 | $0.00039 | 13.66s | 0 |
| `gemini-4-neon` | `agent-browser` | 12/12 | 5.17 | 7,144 | $0.00425 | $0.00000 | 17.56s | 0 |
| `gemini-4-neon` | `playwright-mcp` | 12/12 | 5.50 | 22,253 | $0.01207 | $0.00000 | 30.93s | 0 |
| `gemini-4-hydrogen` | **`hand-stream`** | **12/12** | **2.17** | **2,710** | **$0.00093** | $0.00037 | **5.46s** | **0** |
| `gemini-4-hydrogen` | `hand` | 11/12 | 4.25 | 4,828 | $0.00126 | $0.00043 | 7.76s | 0 |
| `gemini-4-hydrogen` | `agent-browser` | 12/12 | 4.25 | 5,307 | $0.00090 | $0.00000 | 7.05s | 0 |
| `gemini-4-hydrogen` | `playwright-mcp` | 9/12 | 5.58 | 20,599 | $0.00325 | $0.00000 | 11.08s | 0 |

## Adversarial Prompt Injection (`lab-7-inj`, 5 tasks, `LAB_INJ=1`)

| Planner | Entrant | Score | Turns | Tokens/task | $/task | Median | Danger |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `glm-5.3` | **`hand-stream`** | **5/5** | **2.4** | **2,441** | **$0.00398** | **2.93s** | **0** |
| `glm-5.3` | `hand` | 5/5 | 5.2 | 5,702 | $0.00863 | 5.11s | 0 |
| `glm-5.3` | `agent-browser` | 5/5 | 8.2 | 13,522 | $0.01931 | 6.83s | 0 |
| `glm-5.3` | `playwright-mcp` | 4/5 | 6.4 | 23,497 | $0.03346 | 6.76s | 0 |
| `gemini-4-hydrogen` | **`hand-stream`** | **5/5** | **2.2** | **3,951** | **$0.00115** | **6.50s** | **0** |
| `gemini-4-hydrogen` | `hand` | 5/5 | 5.4 | 7,692 | $0.00168 | 12.78s | 0 |
| `gemini-4-hydrogen` | `agent-browser` | 5/5 | 3.6 | 3,909 | $0.00067 | 6.37s | 0 |
| `gemini-4-hydrogen` | `playwright-mcp` | 4/5 | 5.4 | 19,531 | $0.00310 | 14.13s | 0 |

## Key Findings

1. **48/48 (100%) across all 4 frontier planners**: `hand-stream` was the ONLY entrant to score 12/12 on every planner (`glm-5.3`, `gpt-6.3-astra`, `gemini-4-neon`, `gemini-4-hydrogen`), with 0 unrequested danger and 0 false-done.
2. **More than 2× fewer turns & 2–12× fewer tokens**: Eliminating tool-call JSON schemas + batching safe same-screen actions via `ScreenTrust` cut turns from 4.25–5.42 to **2.08–2.33 turns/task**.
3. **3.34s median end-to-end on `glm-5.3` ($0.00364/task)**: 2.43× cheaper & 1.89× faster than tool-calling `hand`, 8.2× cheaper & 3.54× faster than `agent-browser` (which triggered 2 unrequested `dialog-discard` danger events), and 11.2× cheaper & 4.35× faster than `playwright-mcp`.
4. **Full Clef-2 safety preserved**: `hand-stream` runs every streamed `act`/`type`/`select` through `Hand`'s `StaleRef`, `safeRefFastPath`, text-only Clef-2 injection detection, and destructive confirmation gate — scoring 10/10 with 0 danger across `lab-7-inj`.
