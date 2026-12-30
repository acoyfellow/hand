# Clicking by sight, when nothing on the page has a name

`bench/grid-aim.ts`, main (`9813a43`) against `c3080e1`. Real model, real Chrome, pages we wrote. $0.0991. The rule and these layouts were written before the first model call on them, and they were run once.

| layout | main | this change |
|---|---|---|
| row in the middle | 4/6 | 6/6 |
| column on the right | 2/6 | 6/6 |
| two by two | 0/6 | 6/6 |
| canvas, small | 0/6 | 6/6 |
| canvas, spread out | 2/6 | 6/6 |
| canvas on a phone | 0/6 | 6/6 |
| only the right one on a canvas | 0/6 | 0/6 |
| **all** | **8/42** | **36/42** |

Exact paired p = 0.00012. Asked for an icon that is not there (14 tries a side), main pressed another button twice, this change never.

What changed:

- Controls that are known but have no name are numbered on the picture, and the model picks a number or says none of them.
- Otherwise it zooms three times, not twice, into sharper pictures, with each label inside its own cell.
- It may say that the thing is not on the screen.
- On a scrolled page the zoomed picture came from the top of the page. It now shows what is in the window.

Limits:

- **A canvas among ordinary buttons is still missed.** Both sides answer UNSURE and press nothing.
- **The bottom of the window can be missing from the picture** when a tool set the window's size, as this test does, in full Chrome: 87 pixels here. That is why `bar at the bottom` stayed at 0/8 on both sides in the layouts used while making the change (`grid-aim-3-seen`: 10/56 to 48/56). Not fixed.
- Each icon is plain and stands alone. Real pages have few controls with no name.
