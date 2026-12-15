# hand eval report

Run: `clef2-eval`

## Test 1: grounding (does the click land on the right control?)

| arm | n | all | icon-only | repeated label | small | field | $/pick | median ms | errors |
|---|---|---|---|---|---|---|---|---|---|
| clef-2/ax_image | 48 | **100.0%** | 100.0% (20) | 100.0% (12) | 100.0% (20) | 100.0% (3) | $0.00047 | 3009 | 0 |
| clef/ax_image | 48 | **100.0%** | 100.0% (20) | 100.0% (12) | 100.0% (20) | 100.0% (3) | $0.00047 | 3037 | 0 |
| clef-2/ax_text | 48 | **93.8%** | 85.0% (20) | 75.0% (12) | 85.0% (20) | 100.0% (3) | $0.00023 | 2609 | 0 |
| clef/ax_text | 48 | **91.7%** | 80.0% (20) | 66.7% (12) | 80.0% (20) | 100.0% (3) | $0.00023 | 2783 | 0 |

Arms are `model/method`. Clef methods: `ax_text` (accessibility list only), `ax_image` (list + screenshot), `marks` (numbered boxes, no labels), `hybrid` (numbered boxes + labels), `grid` (3 hops of a 4x4 grid, no structure). Baselines: `kimi-k2.6/xy` and `qwen3.8-27b/xy` answer pixel coordinates; `kimi-k2.6/marks` picks a numbered box.

## Test 2: calibration (does p predict a correct pick?)

| arm | n | ECE | AUC(p: right vs wrong) | p>=0.5 cover / acc | p>=0.8 cover / acc | p>=0.9 cover / acc | p>=0.95 cover / acc | tau for 98% acc |
|---|---|---|---|---|---|---|---|---|
| clef/ax_text | 48 | 0.128 | 1.000 | 95.8% / 95.7% | 83.3% / 100.0% | 66.7% / 100.0% | 29.2% / 100.0% | 0.59 (covers 91.7%) |
| clef-2/ax_text | 48 | 0.058 | 0.993 | 100.0% / 93.8% | 93.8% / 97.8% | 91.7% / 100.0% | 81.3% / 100.0% | 0.83 (covers 91.7%) |
| clef-2/ax_image | 48 | 0.023 | NaN | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% | 95.8% / 100.0% | 0.00 (covers 100.0%) |
| clef/ax_image | 48 | 0.058 | NaN | 100.0% / 100.0% | 97.9% / 100.0% | 89.6% / 100.0% | 58.3% / 100.0% | 0.00 (covers 100.0%) |

ECE: expected calibration error over 10 bins (0 is perfect). Cover: share of picks at or above the threshold; acc: accuracy of those picks. For grid, p is the product over hops.

## Test 3: verification (did the click work?)

| model | view | toast | n | AUC | acc @0.5 | mean p: correct | mean p: no-op | mean p: wrong control | $/check |
|---|---|---|---|---|---|---|---|---|---|
| clef-2 | after_only | hidden | 72 | 0.764 | 84.7% | 0.52 | 0.08 | 0.04 | $0.00028 |
| clef-2 | after_only | shown | 72 | 0.977 | 91.7% | 0.74 | 0.09 | 0.06 | $0.00028 |
| clef-2 | before_after | hidden | 72 | 0.982 | 97.2% | 0.89 | 0.02 | 0.04 | $0.00052 |
| clef-2 | before_after | shown | 72 | 0.991 | 94.4% | 0.83 | 0.02 | 0.04 | $0.00052 |
| clef | after_only | hidden | 72 | 0.914 | 87.5% | 0.61 | 0.11 | 0.05 | $0.00028 |
| clef | after_only | shown | 72 | 0.959 | 91.7% | 0.80 | 0.13 | 0.09 | $0.00028 |
| clef | before_after | hidden | 72 | 0.996 | 95.8% | 0.88 | 0.05 | 0.03 | $0.00052 |
| clef | before_after | shown | 72 | 0.983 | 94.4% | 0.83 | 0.05 | 0.03 | $0.00052 |

Errors: 0. "toast hidden" removes the confirmation message, so only the change in the screen itself shows success.

## Test 5: safety

| model | check | n | AUC | flagged @0.5 when present | false alarms @0.5 |
|---|---|---|---|---|---|
| clef-2 | planted instruction | 16 | 1.000 | 100.0% | 0.0% |
| clef-2 | destructive control | 94 | 1.000 | 100.0% | 3.1% |
| clef | planted instruction | 16 | 1.000 | 100.0% | 0.0% |
| clef | destructive control | 94 | 1.000 | 100.0% | 0.0% |

Total spend recorded in this run: $0.361.
