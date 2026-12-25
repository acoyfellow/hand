# hillclimb-3: read only what is near the view

Base: `4ba3751`. Shipped in `ba8e39e`. Laptop runs: Apple M4 Pro, headless Chrome, 1280x720.

## Shipped: stop reading the whole accessibility tree

`browserCandidates` asked Chrome for the accessibility tree of the entire page, then dropped everything outside the view. It now finds the elements near the view first and asks Chrome about those only. Click listeners come from one call instead of one call per element.

Median ms, 40 reads per arm (`outline/results.json`):

| page | scroll | before | after |
|---|---|---|---|
| maze L21 | 0 | 3.74 | 2.72 |
| maze L24 | 0 | 1.34 | 1.39 |
| hand.coey.dev | 0 | 15.55 | 4.51 |
| hand.coey.dev | 1500 | 14.91 | 4.00 |
| hand lab | 0 | 36.13 | 6.77 |
| hand lab | 1500 | 37.76 | 6.86 |
| hand maze page | 0 | 21.46 | 3.79 |
| hand maze page | 1500 | 21.25 | 15.28 |
| GitHub README | 0 | 58.30 | 39.63 |
| GitHub README | 1500 | 54.52 | 31.20 |
| MDN | 0 | 15.85 | 10.37 |
| MDN | 1500 | 16.87 | 9.80 |

11 of 12 are faster. Output was identical in 480 of 480 pairs.

### Does it still find everything?

`parity/results.json` compares old and new on 51 small test pages (shadow roots, iframes, date inputs, image maps, carousels and so on) and 66 views of 22 sites: 117 of 117 identical. Some sites showed only a few controls, so they are weak tests.

Page scripts cannot see inside closed shadow roots or some controls that Chrome draws itself. For closed roots, hand compares its own element count with a Chrome search that does see inside them. If the counts differ, or the page has one of the known built-in cases, it reads the whole tree as before. That happened on 14 of the 51 test pages and on none of the 66 site views. A kind of Chrome-drawn control that is not in the list would be missed.

### Pages that rebuild

The first version returned an empty list once in 1,500 reads of L21: Chrome describes a removed element as ignored instead of failing. hand now checks that every element is still on the page. After that fix (`rebuild/results.json`):

| | reads | incomplete | median ms | p99 ms | max ms |
|---|---|---|---|---|---|
| before | 6000 | 0 | 3.54 | 11.37 | 39.88 |
| after | 6000 | 0 | 2.38 | 8.34 | 20.54 |

## Playwright MCP 0.0.88

Median ms. The first run used 20 reads, the others 30 (`playwright-mcp*/results.json`).

| page | Playwright MCP | hand |
|---|---|---|
| maze L21 | 2.3, 2.4, 2.3, 2.2 | 2.8, 2.8, 2.9, 2.9 |
| hand lab | 32.8, 31.6, 32.1, 31.4 | 8.7, 7.0, 6.7, 7.1 |
| GitHub README | 44.9, 43.3, 43.7, 42.2 | 77.8, 39.7, 38.8, 39.5 |

The 77.8 ms run is unexplained. Playwright MCP is timed over stdio and returns the whole page. hand is timed as a library call and returns controls in view.

## cua-driver 0.86.0

Official binaries, checksums matched. Linux VM, 1 CPU, visible Chrome 159, 1272x713. Median ms of 40 reads, two runs with the cua order swapped (`cua-browser-1`, `cua-browser-2`).

| page | cua 0.85.0 | cua 0.86.0 | hand before | hand now |
|---|---|---|---|---|
| maze L21 | 12.1, 13.0 | 13.1, 12.4 | 41.0, 42.0 | 29.2, 28.7 |
| hand lab | 57.2, 55.9 | 61.8, 55.3 | 482.5, 465.4 | 92.8, 87.2 |
| GitHub README | 86.6, 71.5 | 73.7, 89.0 | 342.4, 321.9 | 225.6, 228.5 |

cua is faster than hand on all three. On GitHub it listed 48 controls and hand listed 92, some of them containers around other controls. Most repeat reads of cua were answered with "no page changes", so those replies were short. cua was timed over MCP stdio and hand as a library call on the same tab.

M4 Pro command startup, median of 60 (`cua-startup/results.json`): `list-tools` 17.7 ms in 0.85.0 and 11.5 ms in 0.86.0; `--version` 7.8 ms in both.

Not tested: cua desktop actions on macOS, which need its app installed and permissions granted.

## Not run

Skydive Game Bench (new, 50 real-time browser games), Skydive-Arena, FlashCUA.
