# doubt-2: the doubt rule on requests it was not chosen from

60 typing requests, committed in `55cfe2b` before any model saw them. No browser: each request names the fields on screen, and the right text for each is fixed in `bench/doubt-cases.ts`. All fields must be right. One repeat; `doubt-1` ran three and gave the same counts per request.

| what decides the text | right | text is in the request | text must be worked out | type nothing | cost per request |
|---|---|---|---|---|---|
| before: no doubt rule | 46/60 | 19/20 | 16/28 | 11/12 | $0.000110 |
| now: doubt over 0.1 | 51/60 | 19/20 | 21/28 | 11/12 | $0.000122 |
| textForFields in src/writer.ts | 51/60 | 19/20 | 21/28 | 11/12 | $0.000127 |
| doubt over 0.05 | 53/60 | 19/20 | 23/28 | 11/12 | $0.000125 |
| doubt over 0.2 | 48/60 | 19/20 | 18/28 | 11/12 | $0.000115 |
| always the writer, no Clairic or gate | 51/60 | 17/20 | 26/28 | 8/12 | $0.000131 |

- The rule fixed 5 requests and broke none: change-code-dash, change-folder-date, change-name-title, change-plate, change-sum.
- Still wrong: change-amount, change-file-ext, change-hash, change-msg-ask, change-msg-late, change-phone, change-zip, copy-search, none-archive. In most, Clairic was sure of the wrong text, so doubt cannot catch them. In two, the writer also typed a name into Search.
- 0.05 did better here. The cutoff stays at 0.1, because moving it now would be choosing it on this test.
- The margin is thin. One fixed request, change-folder-date, had a doubt of 0.101 and another 0.12.
- The requests were written by the same agent that ships hand, which knew how the rule works. They are new, not independent.
