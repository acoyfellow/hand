# hillclimb-8: keys that really press

Base: `8134d9d`. Laptop, headless Chrome 159, macOS. No model was called.

## What was wrong

`Hand.pressKey` and `batch` replied "Pressed X." for keys Chrome ignored. Only Enter, Space, Tab, Escape, Backspace, Delete and the arrows were known. Any other key went out without a key code or text, and a shortcut such as `cmd+a` went out as one key named "cmd+a".

## What changed

- `src/devices/keys.ts` turns a key or shortcut into what Chrome expects: US layout letters, digits and symbols, paging keys, F1 to F12, and cmd, ctrl, alt and shift.
- A key hand does not know now gets a FAILED reply, and nothing is pressed.
- More keys need `confirm`, because more keys now work. Before, only plain Enter and Space did. Now Enter and Space need it with any modifiers, and so does every cmd, ctrl or alt shortcut except arrows, Home, End and the known harmless ones (such as cmd+a and cmd+z).
- Single letters do not need `confirm`. On some sites a letter is a shortcut that can archive or delete. Those shortcuts already fired before this change.

## Against Playwright's keyboard

`keys`, each key pressed once per version in a text area (paging keys on a tall page), sha256 `66db389bccdb6363fcbc0a01b47c39fc22974774749681cfc527482bdecf3494`. "Effect" is the text, selection, focus and scroll position. "Events" is what the page's key listeners saw.

| keys | tried | same effect, before / after | same events, before / after |
|---|---|---|---|
| letters, digits, symbols | 94 | 0 / 94 | 0 / 94 |
| editing keys | 11 | 11 / 11 | 11 / 11 |
| paging keys and F2 | 5 | 1 / 5 | 0 / 5 |
| shortcuts | 11 | 4 / 10 | 0 / 11 |

- F2 and four of the shortcuts do nothing on this page, so "same effect before" means little for those five.
- `ctrl+k` differs: Playwright also deletes to the end of the line, as macOS does. hand only sends the key.
- A first run found two faults, both fixed before this one: `+` alone was refused, and `cmd+shift+p` reported a capital P.
- Not tried: cut, copy and paste, because they could touch the clipboard of the person using the laptop.

## Real sites

`sites`, 5 presses per version, sha256 `b453ea3f3dba48f306f758f82564f97ca0323e1809a71451584aeefcadd571ae`.

| site | key | expected | before | after | Playwright |
|---|---|---|---|---|---|
| GitHub | / | opens search | 5 | 5 | 5 |
| crates.io | s | focuses search | 5 | 5 | 5 |
| docs.rs | ? | opens keyboard help | 5 | 5 | 5 |
| Wikipedia | PageDown | scrolls down | 0 | 5 | 5 |
| Wikipedia | End | scrolls to the end | 0 | 5 | 5 |

One-letter site shortcuts already worked, because those sites only read the key's name. The gain on real sites is paging.

## Enter and Space

`enter`, the check from hillclimb-7, still passes 5 of 5, sha256 `3b8ead865bf648bb8117a0ac2eb57b6afab9358bf941a8e3ad8ad0acfd380047`.
