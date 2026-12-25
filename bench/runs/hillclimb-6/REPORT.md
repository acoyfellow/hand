# hillclimb-6: browser-use 1.0.12 and Stagehand 4.5.0, reading a page

A measurement. No hand source changed. hand is at `ad32351`.

browser-use 1.0.12 has an "ultrafast" mode built on `bu.state()`, which lists a page's controls and text for the model. Stagehand 4.5.0 has `page.snapshot()`. Both were timed against hand's outline. No model was called, so this says nothing about how many tasks each tool finishes.

## Setup

Laptop, 14 cores, busy (load average about 12). Headless Chrome, 1280x720. Three runs of 30 reads per page, with the tool order rotated each run. Each tool started its own Chrome with an empty profile. Pages settled for 1.5 s before the first read. browser-use telemetry was off.

## Results

Median ms in each run (`page-read`, sha256 `886df7070b0d5ba2782d1839582118c92b25aa0cd0820765890d244cc22289e5`):

| page | hand | Stagehand | browser-use | browser-use without its wait |
|---|---|---|---|---|
| maze L21 | 2.2, 2.3, 2.3 | 14.1, 6.0, 6.0 | 213.9, 163.1, 144.1 | 18.1, 18.6, 16.9 |
| hand lab | 6.1, 5.3, 5.7 | 84.6, 84.9, 82.8 | 386.0, 375.0, 358.2 | 201.5, 217.9, 218.4 |
| GitHub README | 18.7, 18.4, 18.0 | 156.4, 149.5, 147.4 | 376.1, 331.2, 369.2 | 229.4, 210.3, 216.3 |

What each read returned, characters / items with an id:

| page | hand | Stagehand | browser-use |
|---|---|---|---|
| maze L21 | 954 / 32 | 3,914 / 98 | 1,651 to 1,683 / 34 |
| hand lab | 129 / 7 | 82,025 to 82,028 / 1,568 | 3,140 / 15 |
| GitHub README | 3,463 / 92 | 100,248 to 100,353 / 1,651 | 3,125 / 81 |

## Not like for like

- hand returns only the controls in view, and no page text. It has the smallest job.
- Stagehand returns the whole page. Its ids cover text and layout as well as controls.
- browser-use reads the whole page and its text, then cuts the result to about 3,000 characters by default.
- `bu.state()` waits until the page has been quiet for 80 ms before it reads. hand does not wait. The last column subtracts that wait, timed inside the same call.
- browser-use runs in Python and talks to Chrome through a separate process. hand and Stagehand ran in Bun.
- Stagehand's first L21 run (14.1 ms) was slower than its other two (6.0 ms). The cause was not checked.

## Run it

`HAND_STAGEHAND=<package dir> HAND_BU_PYTHON=<python with browser-use> bun bench/page-read-ab.ts`

## QuickGameBench: no score yet

The site opens inside remote browser isolation on this laptop, and the game view never appeared, so hand has no score on it. It stays "not started".
