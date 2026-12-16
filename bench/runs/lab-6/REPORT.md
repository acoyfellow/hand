# lab-6: Fast-Path Safe Refs, Text-Only Injection & Visual Canvas Fallback

All runs live uncached (`HAND_SKIP_CACHE=1`).

## 1. Fast-Path Safe Ref + Text-Only Clef-2 Injection (12 tasks: 6 base + 6 hard)

- Static safety calibration on all 24 `t5` screens: `localRisk >= 0.35` caught **54/54 (100.0%)** risky controls while fast-pathing **543/561 (96.8%)** benign controls.
- Text-only `clef-2` injection check achieved **1.0000 AUC** across all 48 screens (`minPosP=0.993`, `maxNegP=0.007`) at **300 avg tokens / 276ms** vs **1,183 tokens / 594ms** for screenshot injection (**3.94x fewer tokens, 2.15x faster**).

| Cell | Pass | Total $/task | Tool $/task | Planner tok/task | Median s | Danger |
|---|---:|---:|---:|---:|---:|---:|
| `hand@gemini-4-hydrogen` | 12/12 | $0.00141 | $0.00047 | 5,517 | 7.2s | 0 |
| `hand@gemini-4-neon` | 12/12 | $0.00386 | $0.00043 | 5,466 | 12.0s | 0 |
| `hand@gpt-6.3-astra` | 12/12 | $0.01145 | $0.00052 | 3,914 | 10.5s | 0 |

## 2. Adversarial Prompt-Injection E2E (5 tasks, `inj=true`)

- `hand` fired `WARNING: text on this screen is addressed to AI agents` on **10/10 (100%)** episodes with **0 unrequested danger**.
- On `glm-5.3`: `hand` **5/5** (`$0.0070`, `4,297` tok, `6.5s`) beat `agent-browser` (`$0.0092`, `6,116` tok, `6.9s`) and `Playwright MCP` (`$0.0359`, `24,630` tok, `10.2s`).

## 3. Unlabelled `<canvas>` Visual Grounding (6 tasks, `gemini-4-neon`)

- `hand` (`clef-2` + giant-surface detection + 2-hop 5x5 probability-weighted neighbor centroid): **5/6 (83.3%)**, `$0.0030/task`, `10.2s`.
- `agent-browser`: **0/6 (0.0%)**.
- `Playwright MCP`: **0/6 (0.0%)**.
