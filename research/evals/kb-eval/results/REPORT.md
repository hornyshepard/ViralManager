# Knowledge-base eval: results

40 queries, 2204 graded (query, note) pairs. Judge: Claude Opus 5.5, rubric 0-3 (scripts/kb-eval.js). P@k = share of the k notes graded 2 or 3; P3@k = graded 3; nDCG@k against the best notes any approach found; reach = distinct notes over the set; top = how often the most offered note appears. Cost (eval) is what the run paid, with Claude's catalogue mostly read from the prompt cache; cost (cold cache) is the same call when the cache has expired, the app's usual case. Preparation (vectors, English index) is counted once, apart.

## Real tasks (25, k = 15)

| Approach | P@k | P3@k | nDCG@k | mean grade | reach | top | cost / query (eval) | cost / query (cold cache) | median time |
|---|---|---|---|---|---|---|---|---|---|
| bm25 | 0.23 | 0.08 | 0.32 | 0.97 | 112 | 20/25 | $0.0000 | $0.0000 | 13 ms |
| bm25-bi | 0.33 | 0.12 | 0.42 | 1.15 | 127 | 18/25 | $0.0000 | $0.0000 | 16 ms |
| vec | 0.41 | 0.16 | 0.49 | 1.31 | 105 | 20/25 | $0.0000 | $0.0000 | 166 ms |
| hybrid | 0.42 | 0.15 | 0.51 | 1.34 | 105 | 20/25 | $0.0000 | $0.0000 | 173 ms |
| bm25-ro | 0.29 | 0.11 | 0.35 | 1.05 | 145 | 15/25 | $0.0006 | $0.0006 | 5431 ms |
| claude-haiku | 0.45 | 0.18 | 0.61 | 1.52 | 96 | 21/25 | $0.0097 | $0.07 | 4210 ms |
| claude-sonnet | 0.63 | 0.26 | 0.74 | 1.84 | 71 | 23/25 | $0.03 | $0.27 | 3117 ms |
| sonnet-pool | 0.63 | 0.26 | 0.77 | 1.87 | 73 | 22/25 | $0.02 | $0.07 | 2146 ms |

## Campaign steps (15, k = 10)

| Approach | P@k | P3@k | nDCG@k | mean grade | reach | top | cost / query (eval) | cost / query (cold cache) | median time |
|---|---|---|---|---|---|---|---|---|---|
| bm25 | 0.33 | 0.12 | 0.33 | 1.14 | 95 | 9/15 | $0.0000 | $0.0000 | 16 ms |
| curated | 0.64 | 0.26 | 0.51 | 1.79 | 120 | 3/15 | $0.0000 | $0.0000 | 0 ms |
| bm25-bi | 0.39 | 0.20 | 0.39 | 1.24 | 118 | 5/15 | $0.0000 | $0.0000 | 39 ms |
| vec | 0.48 | 0.20 | 0.45 | 1.49 | 92 | 8/15 | $0.0000 | $0.0000 | 140 ms |
| hybrid | 0.55 | 0.28 | 0.53 | 1.59 | 103 | 6/15 | $0.0000 | $0.0000 | 169 ms |
| curated-vec | 0.67 | 0.29 | 0.58 | 1.83 | 132 | 3/15 | $0.0000 | $0.0000 | 139 ms |
| bm25-ro | 0.41 | 0.16 | 0.41 | 1.35 | 109 | 5/15 | $0.0002 | $0.0002 | 1905 ms |
| claude-haiku | 0.76 | 0.41 | 0.68 | 2.11 | 124 | 3/15 | $0.0059 | $0.07 | 1520 ms |
| claude-sonnet | 0.88 | 0.47 | 0.81 | 2.34 | 113 | 5/15 | $0.02 | $0.27 | 2012 ms |

