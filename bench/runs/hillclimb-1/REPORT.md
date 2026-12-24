# hillclimb-1: faster browser outline, Playwright MCP 0.0.88

Base: `76f7cd6`. Machine: Apple M4 Pro, 48 GB, headless Chrome 159.0.8154.113, 1280x720.

## Outline: skip off-screen elements in the page

`browserCandidates` asked Chrome for the event listeners of every element on the page, one call each, then dropped the ones outside the view. The page-side scan now drops elements more than 200 px outside the view first. The scans also overlap the accessibility read, and `DOM.getDocument` no longer returns the whole tree, which nothing used.

Median ms per read, 40 reads per arm, order alternated (`outline/results.json`):

| page | scroll | controls | before | after |
|---|---|---|---|---|
| maze L21 | 0 | 32 | 4.77 | 3.91 |
| maze L24 | 0 | 2 | 1.76 | 1.34 |
| hand home | 0 | 10 | 25.70 | 17.08 |
| hand home | 1500 | 2 | 27.68 | 16.41 |
| hand lab | 0 | 7 | 54.49 | 37.87 |
| hand lab | 1500 | 1 | 53.02 | 37.66 |
| hand maze | 0 | 8 | 38.39 | 23.64 |
| hand maze | 1500 | 24 | 38.96 | 23.80 |
| GitHub README | 0 | 92 | 147.87 | 64.27 |
| GitHub README | 1500 | 15 | 141.19 | 56.76 |
| MDN HTML | 0 | 64 | 31.18 | 16.27 |
| MDN HTML | 1500 | 48 | 32.27 | 17.25 |

Before and after returned the same controls, names, ids and boxes in 479 of 480 pairs. The one mismatch was on L21, which rebuilds its buttons every 500 ms. A separate check found the same mismatch rate there when the old code was compared with itself (17 of 958 pairs) as when old was compared with new (16 of 936).

A read that lands during such a rebuild can return a partial list. That was true before this change and still is.

## Playwright MCP 0.0.88

Median ms of 20 reads (`playwright-mcp/results.json`). Playwright MCP is timed through its stdio server and returns the whole page. hand is timed as a library call and returns only controls in view.

| page | 0.0.84 | 0.0.88 | hand | 0.0.88 characters | hand characters |
|---|---|---|---|---|---|
| maze L21 | 3.4 | 3.8 | 4.7 | 4,796 | 954 |
| hand lab | 50.5 | 33.1 | 39.5 | 77,018 | 129 |
| GitHub README | 51.3 | 46.2 | 62.6 | 88,034 | 3,463 |

hand is slower than 0.0.88 on all three pages, and sends far less text to a model.

The Playwright MCP arms ran one after the other, not alternated, so small gaps between them may be noise.

## L24: compact commands vs JSON tool calls

The first L24 page put each target's click coordinates in its accessible name, so a model could copy them, and its model arm scored 0/30 because the header offset was added twice. The names now carry no coordinates. The model gets hand's control list and replies with a control id, as `c e2` or as a JSON tool call. Live Worker, Workers AI, 30 targets x 3 rounds (`../../maze/l24-aim-results.json`):

| arm | hits | median ms a turn | mean ms a turn | output tokens |
|---|---|---|---|---|
| code only, no model | 90/90 | 113.6 | 106.0 | none |
| granite-4.0-h-micro, compact | 90/90 | 743.2 | 924.0 | 4 |
| granite-4.0-h-micro, JSON | 90/90 | 1243.2 | 1377.9 | 22 |
| llama-3.1-8b, compact | 0/90 | 195.0 | 200.5 | 4 |
| llama-3.1-8b, JSON | 90/90 | 258.6 | 276.6 | 22 |

Compact commands cut granite's median turn by 40%. They broke llama-3.1-8b: it gave a valid id for the wrong control every time. A miss leaves the page unchanged and temperature is 0, so those 90 misses are one failure repeated, not 90 separate ones. Compact commands were not added to hand's planners.

These runs read the accessibility tree. They are not comparable to the Aim Trainer times CMU reports for FlashCUA and Skydive, which work from screenshots on a different page. Most of the code-only time is Chrome delivering the click; the read itself took about 5 ms.

## Not measured

cua-driver 0.85.1 (a tag with no GitHub release page when checked), browser-use 1.0.12, FlashCUA and Skydive.
