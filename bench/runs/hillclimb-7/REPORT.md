# hillclimb-7: wait for the server, and an Enter key that works

Base: `8652ace`. Laptop, headless Chrome, 1280x720, busy (load average about 20). Old and new code take turns. No model was called.

## What was wrong

1. After a click, hand waited about 55 ms for a change, looked once more, then said "No change in the controls or text". A page that needed 200 ms to hear from its server got that reply even when the click worked, which invites a second click.
2. hand sent Enter to Chrome without its text. Chrome then submits no form, presses no button and adds no new line.

## What changed

- hand watches the page, fetch and script requests that start after its action, and looks again once they are answered. The idea comes from browser-use's `settle()`.
- It ignores requests that were already open, requests older than 1.5 s, and requests left over from a page it has navigated away from.
- After typing in a search box or combo box, it waits for a 300 ms pause, because those boxes wait before asking for suggestions.
- Enter and Space carry their text. Both still need `confirm`, and hand now settles after them.
- This needs a CDP session with `on`, as Playwright and Puppeteer have. Without it, the wait works as before.

## Clicks on test pages

`settle`, 20 clicks per page and version through `hand.act`, sha256 `2b3599467bebc5a347d9128af3991461517d481ba76accbb3cfc2e2dfad6497b`. "Right" means the reply names the final text, or says nothing changed when nothing did.

| page | right before | right after | median ms before | after |
|---|---|---|---|---|
| server answers in 100 ms | 20 | 20 | 257 | 290 |
| server answers in 200 ms | 0 | 20 | 272 | 361 |
| server answers in 300 ms | 0 | 20 | 264 | 503 |
| server answers in 600 ms | 0 | 20 | 247 | 811 |
| server answers in 1200 ms | 0 | 20 | 246 | 1419 |
| loading message, then answer at 400 ms | 0 | 20 | 183 | 623 |
| two requests in a row, 200 ms each | 0 | 20 | 281 | 560 |
| link to a page that takes 400 ms | 20 | 20 | 602 | 602 |
| saves, then opens the next page | 20 | 20 | 606 | 619 |
| timer of 300 ms, no request | 0 | 0 | 300 | 273 |
| instant change | 20 | 20 | 174 | 173 |
| instant change, page polls all the time | 20 | 20 | 199 | 217 |
| instant change, long poll open | 20 | 20 | 174 | 204 |
| click does nothing | 20 | 20 | 243 | 236 |
| click starts a request that never ends | 20 | 20 | 276 | 1762 |

## Real sites

`sites`, 10 runs per site and version, sha256 `1bb1118e5e01860e7e955af905195ec8069817294a81bf5d9cdda67601baf9c9`. Type a search (and press Enter where marked), settle, list the controls, then list them again 3 s later. "Same" means the two lists match.

| site | page changed, before / after | same, before / after | median ms, before / after |
|---|---|---|---|
| Wikipedia suggestions | 10 / 10 | 0 / 10 | 81 / 844 |
| Wikidata suggestions | 10 / 10 | 0 / 0 | 80 / 800 |
| crates.io, Enter | 0 / 10 | 10 / 10 | 163 / 489 |
| pub.dev, Enter | 0 / 10 | 10 / 9 | 163 / 643 |
| MDN search, Enter | 10 / 10 | 10 / 10 | 265 / 262 |

- Wikidata: the first list lacked 26 controls before and none after, but it still held something that was gone 3 s later. What that was is not known.
- crates.io and pub.dev look "same" before only because Enter did nothing.
- The pub.dev miss took 2.2 s, past the limit.
- An earlier version without the search pause got Wikipedia right 4 times in 10. The pause was added because of that run, so Wikipedia is not an independent check of it.
- hn.algolia.com and openlibrary.org were tried first and dropped: no search box was in hand's list there.

## Keys

`keys`, one press each, sha256 `f1cee22bf7f2a62919ef34f4ab7b1a4b08eea9c36f77445c4c1331937c57facf`.

| focus | key | before | after |
|---|---|---|---|
| form field | Enter | nothing | submitted |
| text area | Enter | nothing | new line |
| button | Enter | nothing | pressed |
| button | Space | pressed | pressed |
| check box | Space | ticked | ticked |

## Still missed

- Changes on a timer with no request.
- Answers slower than about 1.5 s.
- Suggestions from a field that is a plain text box, if it pauses before asking.
- Requests made inside frames from another site.
