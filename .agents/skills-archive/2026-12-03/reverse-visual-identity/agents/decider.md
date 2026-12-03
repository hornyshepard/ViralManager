# Decider: from many rules to one grammar

Read `_common.md` first. Inputs: every `$B/visual/rules.*.jsonl`, `$B/official.md`, the notes files, the template
and exemplar tags.

1. Merge duplicates, settle conflicts between agents (re-check the evidence when two agents disagree).
2. Compare with `official.md`: rules that match become `official`; rules that differ become `drift` with both sides.
3. Era: rules true only in an old era become `retired`.
4. **Grammar**: write `$B/visual/grammar.md`: what is fixed (never moves), what flexes (and within what range), which
   template for which job, how the attributes combine (for example "illustrated character + speech bubble only on
   paper ground, never on a photo").
5. **Why**: for each `decided` or `official` rule, the reason behind it: quoted (`official`, `stated`) or our reading
   (`inferred`), one sentence. The reasons are what let us make new pieces they would have made.
6. **Gaps**: jobs the brand has never done visually (for example a price promo, a hiring post, a carousel) and, for
   each, how the grammar suggests it would be done; status `gap`, waiting for a yes.
7. **Never list**: 10-20 things the brand does not do, each with the share of pieces that confirm it.
Write the merged result to `$B/visual/rules.jsonl` (all rules, final statuses).
