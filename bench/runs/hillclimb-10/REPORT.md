# hillclimb-10: empty and doubtful text

Real model calls, gateway cache off. "Before" is bench-10 on c177337, run by the parent thread and not committed; "after" is bench-11 on 550c10a. 3 repeats each.

| | before | after |
|---|---|---|
| relay, 30 tasks x 3 | 86/90 | 90/90 |
| relay, said done but failed | 4 | 0 |
| relay h-shop-priciest-coupon | 0/3 | 3/3 |
| relay h-chat-first-name | 2/3 | 3/3 |
| relay cost per task | $0.00161 | $0.00159 |
| duet, 30 tasks x 3 | 72/90 | 72/90 |
| tasks with a planted instruction, each arm | 15/15 | 15/15 |

No task got worse in either arm.

## The empty writer reply

- The writer's limit was 400 tokens and DeepSeek V4.1 Flash reasons first by default. hand's "thinking off" option sends nothing for this model.
- Sending the same request 150 times with the 400 limit: 3 replies stopped at exactly 400 tokens with finish_reason "length" and empty content (limit-400-x150.jsonl). hand read that as "no text needed" and typed Clairic's guess, "thank".
- Now a cut-off reply without an answer is asked again with a limit of 2000. If that is cut off too, it is an error.
- bench-11 never needed the retry: its longest writer reply was 367 tokens. So 3/3 on h-chat-first-name does not by itself prove the retry. A forced test does: with the first call's limit lowered to 60, the real model was cut off 20 of 20 times, and all 20 retries returned "Thanks".

## The doubtful text

- Clairic returned "SAVE" with confidence 0.63 and 0.05 for "no value". The other 0.32 is doubt about which text is right.
- relay now asks the writer when that doubt is over 0.1, and does not offer the text if the writer does not back it.
- The 0.1 was chosen by looking at past runs of these same 30 tasks, including this one. Right values had at most 0.082. The margin is thin, and it has not been tested on tasks it was not chosen from.
- This part is in the bench's relay arm. In src/ it is only the exported unsureOfText.

## Not done

- reasoning_effort "none" gave the right message 20 of 20 times with 16 tokens instead of 138 to 264 (limits-and-thinking-x20.jsonl). It was not run on the full bench or writer eval, so it is not used.
- Median seconds per task: relay 3.5, duet 2.7. bench-9 had 2.9 and 2.4. duet's code did not change, so machine load explains at least part of it.
