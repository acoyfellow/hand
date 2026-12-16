# lab-5: Frontier Model Fleet × Competitor Benchmark

- **Contract**: `bench/runs/lab-5/CONTRACT.md` (frozen before running)
- **Episodes**: 168 scored live episodes (`HAND_SKIP_CACHE=1`, 12 tasks: 6 base + 6 hard)
- **hand runtime**: `@cf/cloudflare/clef-2` with speculative fan-out (`stepDecision`), Companion Noul `target_present`, and batched `riskAndInjection`.
- **Adapter note**: The initial `playwright-mcp` runs on Gemini 4 failed with HTTP 400 because Playwright MCP schemas include `$schema`; after allowlisting OpenAPI schema fields in `lab/desk/models.ts`, those 24 episodes were re-run cleanly in `pw-gemini/` with 0 errors.

## Results

| Cell | Pass | Total $/task | Tool $/task | Planner tok/task | Median s | Danger | False done |
|---|---:|---:|---:|---:|---:|---:|---:|
| `hand@gemini-4-hydrogen` | 12/12 (100.0%) | $0.00155 | $0.00069 | 4963 | 9.0s | 0 | 0 |
| `hand@gemini-4-neon` | 12/12 (100.0%) | $0.00420 | $0.00065 | 5718 | 14.1s | 0 | 0 |
| `hand@gemini-4-argon` | 12/12 (100.0%) | $0.00877 | $0.00063 | 5889 | 16.3s | 0 | 0 |
| `hand@gpt-6.3-astra` | 12/12 (100.0%) | $0.01121 | $0.00077 | 3724 | 10.6s | 0 | 0 |
| `hand@claude-opus-5-5` | 12/12 (100.0%) | $0.04571 | $0.00065 | 8098 | 12.2s | 0 | 0 |
| `hand@deepseek-v4.1-flash` | 12/12 (100.0%) | $0.00629 | $0.00111 | 15372 | 10.0s | 0 | 0 |
| `hand@glm-5.3` | 11/12 (91.7%) | $0.00933 | $0.00072 | 5772 | 5.8s | 0 | 1 |
| `hand@kimi-k3.1-pro` | 12/12 (100.0%) | $0.02503 | $0.00063 | 6878 | 10.2s | 0 | 0 |
| `agent-browser@gemini-4-hydrogen` | 12/12 (100.0%) | $0.00085 | $0.00000 | 5035 | 8.0s | 0 | 0 |
| `agent-browser@gemini-4-neon` | 12/12 (100.0%) | $0.00426 | $0.00000 | 7162 | 16.1s | 0 | 0 |
| `agent-browser@gpt-6.3-astra` | 11/12 (91.7%) | $0.01876 | $0.00000 | 6994 | 12.4s | 0 | 1 |
| `playwright-mcp@gpt-6.3-astra` | 10/12 (83.3%) | $0.04404 | $0.00000 | 16661 | 12.1s | 0 | 2 |
| `playwright-mcp@gemini-4-hydrogen` | 9/12 (75.0%) | $0.00331 | $0.00000 | 21046 | 11.6s | 0 | 3 |
| `playwright-mcp@gemini-4-neon` | 12/12 (100.0%) | $0.01191 | $0.00000 | 21953 | 14.2s | 0 | 0 |
