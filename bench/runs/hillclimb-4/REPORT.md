# hillclimb-4: one page scan, one measuring call

Base: `dc3196a`. Shipped in `dd864b8`. Laptop runs: Apple M4 Pro, headless Chrome, 1280x720.

## Shipped

A profile on the Linux VM showed the time going into many small calls: on GitHub, 262 box reads and 188 accessibility reads for one look. hand now:

- walks the page once, finding controls, clickable elements and click listeners together. It used to make three separate passes;
- gets every box and clickable name in one call. Chrome is still asked for the box of SVG shapes and of elements split over lines or columns, because the page reports those differently;
- looks 32 px past the edge of the view instead of 200.

The role and name of each control still come from one Chrome accessibility call per control.

Median ms, 40 reads per arm (`outline/results.json`, sha256 `206b7d779225d47bc8e1e5eb53951eca38ee953975173bb063af2f17dcc1de56`):

| page | scroll | before | after |
|---|---|---|---|
| maze L21 | 0 | 2.43 | 2.05 |
| maze L24 | 0 | 1.31 | 0.84 |
| hand.coey.dev | 0 | 3.90 | 2.94 |
| hand.coey.dev | 1500 | 3.51 | 2.66 |
| hand lab | 0 | 6.31 | 4.92 |
| hand lab | 1500 | 10.08 | 7.03 |
| hand maze page | 0 | 3.40 | 2.69 |
| hand maze page | 1500 | 15.78 | 15.72 |
| GitHub README | 0 | 37.86 | 20.48 |
| GitHub README | 1500 | 30.37 | 11.81 |
| MDN | 0 | 9.93 | 6.75 |
| MDN | 1500 | 9.30 | 6.28 |

11 of 12 are faster and one is level. Output was identical in 480 of 480 pairs.

### Same controls found?

`parity/results.json` (sha256 `f2f4aec8aeedc862e69e41044e62efd66896f9ad794b90d49e205f76f3de965e`): 58 small test pages and 66 views of 22 sites, 124 of 124 identical. Seven test pages are new. Three of them caught mistakes in earlier versions of this change: SVG strokes, a link split over columns, and a click listener on a thin SVG line.

An earlier, stopped parity run marked Stack Overflow "unstable", which means the page changed between reads. It was identical in the final run.

Chrome lends page scans a helper that lists click listeners. If the page defines its own function with that name, hand asks Chrome about each element instead, which is slower.

### Pages that rebuild

Maze L21 (`rebuild/results.json`, sha256 `6a0b1ef79952ddbc62695f65761ec36ebbf6edc37387a6a90a89075598e7a69f`):

| | reads | incomplete | median ms | p99 ms | max ms |
|---|---|---|---|---|---|
| before | 6000 | 0 | 2.35 | 8.27 | 12.45 |
| after | 6000 | 0 | 1.83 | 8.58 | 61.62 |

The slowest reads did not improve, and one took 61.62 ms.

## cua-driver 0.86.0

Linux VM, 1 CPU, visible Chrome 159, 1272x713. Median ms of 40 reads, two runs (`cua-browser-1`, `cua-browser-2`). cua ran first both times.

| page | cua 0.86.0 | hand before | hand now |
|---|---|---|---|
| maze L21 | 13.6, 13.6 | 27.8, 28.9 | 18.4, 17.6 |
| hand lab | 64.5, 57.0 | 110.1, 100.7 | 90.0, 82.7 |
| GitHub README | 74.4, 68.1 | 245.7, 258.1 | 110.2, 109.5 |

cua is still faster on all three. On GitHub it listed 48 controls and hand listed 92. Most repeat reads of cua were answered with "no page changes". cua was timed over MCP stdio and hand as a library call on the same tab.

## Playwright MCP 0.0.88

Median ms of 30 reads, three runs (`playwright-mcp-*`).

| page | Playwright MCP | hand |
|---|---|---|
| maze L21 | 2.5, 2.5, 2.3 | 2.2, 2.4, 2.4 |
| hand lab | 34.5, 32.4, 32.5 | 5.4, 6.0, 7.2 |
| GitHub README | 47.2, 46.7, 43.4 | 21.8, 21.4, 21.4 |

L21 is level. Playwright MCP is timed over stdio and returns the whole page. hand is timed as a library call and returns controls in view.

## Scouting

No new stable releases of the tools hand is compared with; cua-driver has a 0.86.1 nightly, not measured. New paper logged: DuplexOne (2612.40869), numbers from its abstract.

Correction: the lab page listed Skyfall twice, and the entry added in hillclimb-2 wrongly said hand had not run it. That entry is removed; the measured one from 23 December stays.
