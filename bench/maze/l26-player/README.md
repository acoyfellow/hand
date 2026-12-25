# L26 player

Plays [L26 · LANDFALL 1M](https://maze.customer0.dev/l26) with one real mouse, using trusted browser input through `hand`. It is hand-written rules. No model runs while it plays.

```sh
bun bench/maze/l26-player/play.ts                      # watch it; landings count toward the public career total
bun bench/maze/l26-player/play.ts --test --minutes 20  # headless test game, career reporting blocked
```

## Results with the learning turret

The turret's aim starts at zero. It is corrected only by where its own shells landed, using hostile positions. It is a small online linear model (8 weights), not a neural network. Its four inputs were chosen by hand, and the barrel's speed follows a fixed schedule.

| Test | Learning on | Learning off |
|---|---|---|
| 200 unseen simulated seeds, 5 minutes: died | 0 | 152 |
| Same games: median landed | 367 | 92 |
| Same games: shots that hit | 88% | 19% |

Hit rate climbs from about 40% to 95% in roughly 140 shots. It stays below 100% because hostiles dodge at random. Every game above starts with an untaught turret; on the page it remembers between games until you press FORGET.

In a real browser with a local copy of the page and an untaught turret, all 12 three-minute games survived, and all 3 twenty-minute games reached the limit with 1,888, 1,882 and 1,854 landings.

## Earlier results, before the learning turret

These games used the old turret and hostiles that flew straight in. They are not comparable with the table above.

| Test | Games | Median landed | Died |
|---|---|---|---|
| Simulator, unseen seeds, 5 minutes each | 200 | 367 | 0 |
| Live site, 20 minutes each | 10 | 1,860 (1,812 to 1,895) | 0 |
| Live site again on `hand` 323d282, 20 minutes each | 3 | 1,879 (1,868 to 1,880) | 0 |
| Visible one-core desktop, 20 minutes | 1 | 1,864 | 0 |
| Previous player, live site | 18 | 20.5 | 18, after about 96 s |

Every finished game is in `results.json`. One more desktop run was cut off after about 1,161 landings when its computer shut down. The live games stopped at a 20-minute limit, so how long it can last is not known. The shield took 151 to 186 hits in each finished one; the player survives because landings repair it faster than hostiles wear it down.

## How it works

- `plan.js` predicts each ship's whole route, where routes meet, and when a storm will lift a ship into other traffic. It then picks one click or drag.
- `eyes.js` finds the two storms from the canvas pixels.
- `sim.js` runs the real page script on a virtual clock, with `hand`'s timing measured live (`timing.json`).

## What it is told

- Ship and hostile positions come from the strip list on the page, not from the picture.
- The turret's real firepower is read from the FIREPOWER line on the page.
- Ship speeds, hostile speed, pad positions and storm sizes are constants taken from the game's code.
- It does not read or change game variables.

## Where it came from

DeepSeek V4.1 Flash wrote candidate players over six rounds, reaching a simulated median of 117. This player was then written by the coordinating agent. DeepSeek did not write it.
