# hillclimb-5: video players and date fields without the whole tree

Base: `34b1c66`. Laptop: Apple M4 Pro, headless Chrome, 1280x720, busy at the time (load average about 24). Before and after reads alternate, so both saw the same load.

## Shipped

Chrome draws the buttons in video and audio players, and the fields in date inputs, where page scripts cannot see them. When one was in view, hand gave up its quick read and read the whole accessibility tree. It now asks Chrome what is inside each player or date input and reads only the buttons and fields there.

The page scan also does less work: it checks for carousels only on elements that scroll, and skips controls that are hidden or under 2 px.

Median ms, 40 reads per arm.

Player in view (`outline-players`, sha256 `46ad410e8d48097e2328612c46b7b162ff0383d8f5c286390861ea5ccf033d28`; last row from `outline`):

| page | scroll | before | after |
|---|---|---|---|
| W3Schools video | 800 | 26.87 | 11.76 |
| W3Schools audio | 800 | 25.07 | 11.03 |
| web.dev video article | 2350 | 14.37 | 6.52 |
| hand maze page | 1500 | 15.02 | 7.69 |

No player in view (`outline`, sha256 `95a0f4ad6bf48dbd3e68cc2c915614a8e2211a21fc0dbb0b8e5bb2d8fd87cba6`):

| page | scroll | before | after |
|---|---|---|---|
| maze L21 | 0 | 1.87 | 1.98 |
| maze L24 | 0 | 0.81 | 0.89 |
| hand.coey.dev | 0 | 2.85 | 2.71 |
| hand.coey.dev | 1500 | 2.54 | 2.41 |
| hand lab | 0 | 4.99 | 4.85 |
| hand lab | 1500 | 5.15 | 5.18 |
| hand maze page | 0 | 2.56 | 2.54 |
| GitHub README | 0 | 20.09 | 17.46 |
| GitHub README | 1500 | 11.23 | 11.32 |
| MDN | 0 | 6.39 | 6.30 |
| MDN | 1500 | 5.94 | 5.95 |

GitHub is 13% faster at the top. The rest are level.

`outline-built-in` holds three sites picked first to test this change. None had a player or date field in view, and all were level (-0.4 to +0.6 ms). The sites in the first table were then found by checking 16 pages for players and scrolling to them. No public site with a date input in view was found, so date inputs were timed only on a test page.

### Same controls found?

`parity` (sha256 `e17009a55dd4f0bc5c435c7a0ce6b6d18a6d363f092066b8dca49b5a2d120623`): 70 test pages and 72 views of 24 sites. 141 of 142 identical. The other, a video test page, was still loading: two reads with the old code also disagreed. In a repeat of 40 loads, 35 were identical and in 5 the old code disagreed with itself.

In the timing runs, one read in 40 differed on each of the W3Schools video and audio pages. On the video page a follow-up of 360 reads showed why: an advert changes height after loading, and old-against-old reads show the same jump. The new code never differed on its own there. The audio page was not followed up.

The whole tree is still read for image maps, carousels and closed shadow roots.

### Pages that rebuild

| page | arm | reads | incomplete | median ms | p99 ms |
|---|---|---|---|---|---|
| maze L21 | before | 6000 | 0 | 1.81 | 6.50 |
| maze L21 | after | 6000 | 0 | 1.80 | 6.85 |
| six date inputs, rebuilt every 40 ms | before | 6000 | 0 | 2.39 | 8.44 |
| six date inputs, rebuilt every 40 ms | after | 6000 | 0 | 2.82 | 12.68 |

`rebuild` sha256 `d885271470f04b76fd0244d39fd8c45e353dc624066953288ebe86db43658496`, `rebuild-dates` sha256 `6052b2dfbb797aea8422804a69fde50783f88d2f6b7dab9691cb4722778b10ec`.

The date test is new. It caught a fault in the first version, which missed fields in 8 of 900 reads when Chrome redrew them mid-read. hand now lists the inner fields again after reading and starts over if they changed. On this tiny page the new code is slower, because the whole tree is small.

## Playwright MCP 0.0.88

One run of 30 reads (`playwright-mcp`, sha256 `f22af0f09f58ef339056920281c0f82f521b6f0af52e514a2db9d092eab83268`). Median ms, Playwright MCP then hand: L21 2.4, 2.1; hand lab 34.4, 5.9; GitHub 43.6, 18.9. Playwright MCP returns the whole page over stdio; hand returns controls in view as a library call.

cua-driver was not measured again this time.

## Scouting

No new stable releases of the tools hand is compared with. New benchmark logged: QuickGameBench (arXiv 2612.40075), numbers from the paper's abstract, not run by hand.
