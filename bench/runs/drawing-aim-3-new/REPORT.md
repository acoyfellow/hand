# Pressing what is drawn on a canvas, on a page that also has ordinary buttons

`bench/drawing-aim.ts`, main (`e3dd754`) against `be2da68`. Real model, real Chrome, pages we wrote. $0.0696. The rule and these pages were written before the first model call on them, and they were run once.

| | main | this change |
|---|---|---|
| small panel at the right | 0/6 | 6/6 |
| column in a wide drawing | 0/6 | 2/6 |
| phone | 0/6 | 6/6 |
| scattered | 0/6 | 6/6 |
| **all drawn buttons** | **0/24** | **20/24** |
| presses nothing when nothing fits, or two buttons fit | 16/16 | 16/16 |

Exact paired p = 0.00195. No wrong button pressed on either side.

What changed: when no listed control fits, or the one that does is the canvas itself, hand looks inside the canvases in view, and nowhere else.

- **It never settles a tie.** The first version also looked when two listed buttons fitted equally well. On the pages used while making the change (`drawing-aim-1-seen`) it then pressed something on the canvas 2 times out of 8 when nothing should have been pressed. That was taken out before the new pages were opened (`drawing-aim-2-seen`: 0 of 8).
- **The 4 misses** clicked an empty spot about 25 pixels to the side of the button, near the edge of a 1270 pixel wide canvas. hand said that nothing had changed.
- **It costs more when it looks:** $0.0016 and 1.8 s for each press, against $0.0004 and 0.3 s for main's answer that it is not there.
- **The check on ordinary buttons says nothing here.** It used a button called Publish, which both sides hold back as risky, 8 of 8. On the seen pages, both pressed Save 4 of 4.
- Canvases inside frames are not looked at, nor those smaller than 100 by 60 pixels.
