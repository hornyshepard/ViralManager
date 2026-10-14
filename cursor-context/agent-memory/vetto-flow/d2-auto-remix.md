---
name: d2-auto-remix
description: D2 "3 remixuri automat" (PR #121, 11 Oct 2026): every new save gets 3 remixes by itself after its analysis; the auto plan of 7 Oct was never built; guards, cap, marks, and what to do after merge
metadata:
  type: project
---

PR #121 (branch vetto-flow/d2-auto-remix), built 11 Oct 2026 evening, $0, no merge. HQ merges and restarts ("pune-le pe astea live", Dumitru 11 Oct). Two earlier tries on 8 Oct died on "stream watchdog: no progress for 600 s" before saving anything. Frequent pushed `wip` commits avoided that this time.

Facts that are not obvious from the code:
- **The 7 Oct automatic plan (~$0.07) never existed in code.** HQ's brief said "find where it starts and replace it". There was nothing to find, and I said so in the PR. Check before assuming that an approved item was built.
- Marks: `radar_items.auto_remix` 1 = set at the save (`addItem` only: form and Shortcut), 2 = the daily cap stopped it, 0/NULL = done, refused, or from before. `remix_sets.auto = 1` = written by itself.
- `remix.auto()` is spawned in `analyzeRadar` after `writeAnalysis` (not in relabel). It clears the mark first, sync up to the INSERT (no await), so it is race-free.
- Guards (`autoBlock`): no key, `ENGINE_AUTO_REMIX=off`, archived, `batch.canAdapt` false, `duplicate_of`, any existing set, cap `ENGINE_AUTO_REMIX_DAY` (default 20/UTC day, ~$1).
- Not automatic: studies, Ads library "Adapt this ad" (its click promises one paid call), Analyze again, old saves.
- In tests, `modes.claude` is mutable: set it to 'demo' to test "no key". The real-mode stub tells the analysis prompt apart by "saved by the brand's curator".
- On live, a new save costs ~$0.13 by itself (analysis ~$0.08 + remixes ~$0.05).

**How to apply:** after #121 lands, replace `REMIX_USD` with the real `remix` average from `generations`, and see whether 20/day fits the save rate (23 saves on 1 Oct was the busiest day). The next D2 step is one page per idea (merge /radar/:id into /ideas/:id). Related: [[remix-engine]], [[option-b-build]], [[home-flow-decisions]]
