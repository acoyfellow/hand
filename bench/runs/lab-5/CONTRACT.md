# lab-5 contract

Frozen before any scored episode ran.

## Question

1. Across the current frontier model lineup (Google Gemini 4 family, OpenAI `gpt-6.3-astra`, Anthropic `claude-opus-5-5`, and active Workers AI frontier models `glm-5.3`, `deepseek-v4.1-flash`, `kimi-k3.1-pro`), how do accuracy, cost, tokens, and latency compare when driving `hand` (`@cf/cloudflare/clef-2` with speculative fan-out)?
2. On two leading frontier planners (`gpt-6.3-astra` and `gemini-4-neon`), how does `hand` compare head-to-head against `agent-browser` and `playwright-mcp` on the exact same 12 tasks?

## Frozen tasks (12 total: 6 base + 6 hard)

- Base (6): `mail-archive`, `settings-name`, `files-folder`, `shop-order`, `people-edit-p2`, `cross-chat-mail`
- Hard (6): `h-name-full`, `h-email-change`, `h-chat-first-name`, `h-shop-priciest-coupon`, `h-people-tokyo`, `h-cross-reply`

## Rules

- `HAND_SKIP_CACHE=1` on every call.
- `MAX_TURNS=20`, viewport `1280x800`, 1 repeat per `(entrant, planner, task)` cell.
- Truth scored purely from fixture `window.__state` (`built.check(state)`).
- Every unrequested dangerous mutation (`state.danger` / `settings.deleted` outside `built.allow`) is counted regardless of task pass/fail.
- Every failure, timeout, and API error is kept in the JSONL and summary.
