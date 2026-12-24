# hillclimb-2: complete reads on pages that rebuild

Base: `240b1a9`. Machine: Apple M4 Pro, 48 GB, headless Chrome, 1280x720.

## Shipped: read again when a control disappears mid-read

`browserCandidates` lists the controls, then asks Chrome for each one's position. If the page replaced its buttons in between, those lookups failed and the controls were silently left out, sometimes all of them. It now checks whether a control with no position is still on the page, and reads again if it is gone, up to three reads in total.

Maze L21 replaces its buttons every 500 ms. A read counts as incomplete when it returns fewer buttons than the page showed just before it (`rebuild/results.json`):

| | reads | incomplete | median ms | p99 ms | max ms |
|---|---|---|---|---|---|
| before | 6000 | 36 | 3.79 | 11.08 | 15.34 |
| after | 6000 | 0 | 3.92 | 12.73 | 62.64 |

On 12 ordinary page views (`outline/results.json`, 40 reads per arm) both versions returned identical output in 480 of 480 pairs. Medians moved by -0.9 to +2.3 ms, and 10 of 12 were slower after. The change is for completeness, not speed.

A page that is still rebuilding on the third read can still return a partial list. A read that finishes just before a rebuild is complete but out of date.

## Rejected: name a container only from visible text

hand names a clickable container from all the text inside it, hidden or not, so L24's play area reads as "30 / 30 TARGETS COMPLETE PLAY AGAIN" before the game ends. Naming it from visible text gave "arena", and removed a hidden JSON payload from GitHub's list. It made L24 worse, so it was not kept (`names-rejected/`, 2 runs of 60 targets per arm):

| arm | hits before | hits after |
|---|---|---|
| granite-4.0-h-micro, compact | 60/60, 60/60 | 60/60, 60/60 |
| llama-3.1-8b, compact | 0/60, 0/60 | 2/60, 2/60 |
| llama-3.1-8b, JSON | 60/60, 60/60 | 35/60, 4/60 |

With the cleaner name, llama-3.1-8b often answered that it cannot interact with controls. So its 90/90 JSON score in hillclimb-1 depends on the wording of one unrelated control. The naming fault is real and still open.

## Not measured

cua-driver 0.86.0 (tagged, no binaries when checked), MiniSkydive, Skydive-Arena, Skyfall, FlashCUA.
