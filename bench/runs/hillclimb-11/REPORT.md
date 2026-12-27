# hillclimb-11: the writer decides the text, Clairic only decides which fields a task touches

**Corrected in [`hillclimb-12`](../hillclimb-12/REPORT.md):** the 56 below is one run. Over 5 more runs this rule averaged 55.2 of 60.

**Problem.** Clairic copies the wrong text and is sure of it: "report" where the task wants "report.pdf". hand asked the writer only when Clairic was in doubt, so these were typed as they were.

**Change.** `textForFields` in `src/writer.ts` now sends the writer every field where Clairic found text, or where Clairic is less than 0.9 sure the field stays empty. The writer's answer is final, and it may leave the field empty. As before, every field goes to the writer when Clef says the task needs new text.

| check | before | after |
|---|---|---|
| 60 held-out requests ([`doubt-3`](../doubt-3/summary.json)), run once, after the rule was fixed | 51 | **56** |
| 70 new requests, used to choose the rule ([`text-3`](../text-3/summary.json)) | 49 | 65 |
| relay, 30 tasks x 3 ([`bench-12`](../bench-12/REPORT.md), [`bench-13`](../bench-13/REPORT.md)) | 90/90 | 90/90 |
| relay cost per task | $0.00159 | $0.00167 |
| relay median time per task | 3.3 s | 3.7 s |
| writer alone, 44 cases ([`writer-9`](../writer-9/REPORT.md), [`writer-10`](../writer-10/REPORT.md)) | 42 | 44 |

"Before" on the two request sets is the old rule scored on the same model answers as the other rules. The new rule ran through `textForFields` itself, on its own calls.

## What it costs

- **One held-out request got worse.** `none-keep-name`: "Leave my name as Jordan and just turn on dark mode." Clairic found nothing but was not sure, so the writer was asked, and it typed "Jordan". Six were fixed: change-amount, change-file-ext, change-hash, change-phone, change-zip, copy-search.
- **The writer is asked more often:** 51 of 60 held-out requests, up from 24. Cost per request went from $0.000125 to $0.000172.
- **Time went up,** though part of the 0.4 s is noise: the last two runs of the old rule had medians of 3.4 and 3.3 s.
- **The 30 tasks could not show a gain.** Relay already finished all of them, so they only show that nothing broke.

## How the rule was chosen

The 70 requests in `bench/text-cases.ts` and the first rules to compare were committed before any model saw them. `text-1` (3 repeats) compared those. `text-2` (2 repeats) added rules that use how sure Clairic is that a field stays empty. Right out of 140 in `text-2`:

| rule | right | writer asked | cost per request |
|---|---|---|---|
| before: writer only when Clairic doubts its text | 98 | 42 | $0.000125 |
| Clef checks whether the text is exact, 0.3, 0.5 or 0.7 | 114 | 58 to 60 | $0.000173 to $0.000176 |
| always the writer | 123 | 140 | $0.000236 |
| Clairic decides whether, writer decides which | 122 | 100 | $0.000186 |
| the same, and a blank from the writer wins | 124 | 100 | $0.000186 |
| writer also asked when Clairic is under 0.9 sure the field stays empty | **130** | 102 | $0.000186 |
| the same, under 0.97 | 131 | 110 | $0.000195 |
| the same, under 0.99 | 129 | 116 | $0.000211 |

0.9 was kept over 0.97: one more right is noise, and 0.97 typed into a field that should stay empty.

The last three rows do not use Clef's "needs new text" answer. The shipped rule keeps it, so the writer is never asked about fewer fields than before. In `text-3` both got 65 of 70.

## Still wrong

- In a task that needs a message, the writer also types the person's name into Search (`change-msg-ask`, `change-msg-late`).
- `none-archive`: Clairic and the writer both put the sender's name into Search.
- In the 70: `t-change-domain`, `t-change-msg-yes`, `t-change-time`, and the same two Search cases.

The 70 requests were written by the agent that ships hand. They are new, not independent. `hand` itself does not call `textForFields`; there the planner supplies the text.
