# hillclimb-9: clicks that reach their control

Base: `3bc68fd`. Laptop, headless Chrome, macOS. No model was called.

## What was wrong

hand clicked the middle of the box around a control without checking what was there. The click missed when a link wrapped over two lines, a cookie bar or fixed header lay on top, the control was partly out of view, or another button sat in the middle of it. The reply still said "Clicked".

## What changed

- `src/devices/aim.ts` asks the page which element is at up to 25 spots in each visible part of the control, and picks the first spot that reaches the control and not another control inside it.
- If no spot works, hand scrolls the control to the middle of the view and looks up to four times, 100 ms apart.
- If something still covers it, `act` and `batch` do not click. They reply FAILED and name what is in the way. A batch stops there.
- After a click had to scroll, an old `[id]` that now belongs to another element gets a STALE_REF reply, even if both have the same name. The reply also says to call outline again.
- Typing uses the same point when it has to click a field first.

## Real sites

`aim`, sha256 `95e037ac4f7a5cf495ebad5ac252a498315bc617f935349db68562be3d2ed982`. Both versions clicked every control hand listed in 12 views (six sites, at the top and 900 px down), one try each. The page scrolled back after each click. The benchmark caught every click before the site saw it, so nothing was opened or sent.

| site | controls | reached, before | reached, after |
|---|---|---|---|
| Wikipedia article | 155 | 135 | 152 |
| GitHub repository | 210 | 163 | 210 |
| MDN | 103 | 98 | 103 |
| Open Library | 83 | 52 | 76 |
| W3Schools | 143 | 130 | 138 |
| web.dev | 34 | 30 | 32 |
| all | 728 | 608 | 711 |

- No control that worked before stopped working.
- Of the 120 misses before, 77 hit nothing clickable, 35 hit a different control inside the target, and 8 hit another control.
- Of the 17 left, hand refused 4. The other 13 still miss: 9 hit nothing clickable and 4 hit a control inside the target. For those hand clicks the middle of the visible part, as it has no better answer.
- Finding the point took about 0.8 ms (median per view, 0.4 to 1.1 ms).

## Test pages

Same file. Ten runs per version through `Hand.act`. "Right" means the page recorded a click on the target, or, for the covered button, no click at all.

| page | right, before | right, after | median ms, before / after |
|---|---|---|---|
| plain button | 10 | 10 | 230 / 234 |
| link over two lines | 0 | 10 | 250 / 243 |
| long link over two lines | 10 | 10 | 229 / 244 |
| button under a cookie bar | 0 | 10 | 228 / 339 |
| button half under a cookie bar | 0 | 10 | 256 / 263 |
| button under a fixed header, page can scroll | 0 | 10 | 248 / 243 |
| button in a web component, page can scroll | 0 | 10 | 232 / 248 |
| button half below the fold | 0 | 10 | 245 / 162 |
| cover that goes away after 300 ms | 0 | 10 | 249 / 596 |
| check box drawn by its label | 10 | 10 | 261 / 247 |
| field with a drawn placeholder | 10 | 10 | 220 / 232 |
| card with a button in the middle | 0 | 10 | 309 / 263 |

We wrote these pages to show the fault, so the real sites are the better measure.

## Earlier runs

Two faults showed up in earlier runs and were fixed before this one: controls inside web components were refused with the wrong reason, and a click could go into an embedded video. Those runs are not saved here.

## Not covered

- Controls inside frames. hand does not list them on the page we tried.
- Double click, right click, drag and the desktop and phone devices.
- `test/l26-player.test.ts` failed once during this work. It depends on how busy the machine is: on unchanged code it failed 17 of 42 runs with 14 at a time, and 0 of 10 alone.

## New in the log, not run

IGG (hidden and covered targets) and DuplexGUI (the user keeps talking while the agent works). Their scores are the authors' own.
