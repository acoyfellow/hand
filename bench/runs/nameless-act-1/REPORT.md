# Pressing icons that have no label

`bench/nameless-act.ts`, 16 cases, 3 repeats, main (`277309e`) against this change. Real model, real Chrome, pages we wrote. $0.0626.

| | main | with names |
|---|---|---|
| finds the icon asked for | 0/30 | 30/30 |
| stops at a bin icon given by its [id] | 0/9 | 9/9 |
| presses nothing when the thing asked for is not there | 9/9 | 9/9 |

Exact paired p = 0.00024.

- These pages are the best case: every icon's name is in the page's code. On 25 public sites we had not looked at, 10 different controls had no name, all on one site, and 5 of them got one.
- With no names at all, main looks at the screen instead. It chose sensible places but missed the small buttons every time.
- Main's 9/9 in the last row flatters it: in 6 of them it did click, on an empty part of the page.
