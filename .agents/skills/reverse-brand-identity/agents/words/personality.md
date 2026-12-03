# Personality: the person behind the voice

Read `_common.md` first. Inputs: every `$B/copy/rules.*.jsonl`, `lexicon.json`, `surfaces.md`, `official.md` voice
section, the notes.
1. Merge the rules, settle conflicts by rechecking quotes, compare with `official.md` (official / drift), mark
   retired ones by date. Write the final `$B/copy/rules.jsonl`; add `attribute: "never"` rules for the never list.
2. `$B/copy/personality.json`: {"speaker": who talks, "one_line": the voice in one sentence a copywriter can keep in
   mind, "dimensions": [{"name": "funny-serious", "score": 1-5, "note": with 2 unit ids}, ... for funny-serious,
   formal-casual, respectful-irreverent, enthusiastic-matter-of-fact, warm-cool, plain-ornate, local-global],
   "decisions": [{"decision": "calls people 'friend', never 'customer'", "why": "...", "why_source": "inferred|stated|official"}]}.
3. `$B/copy/rewrites.md`: 10 pairs. Left: a line a generic AI or a competitor would write for the same job. Right:
   the same message in the brand's voice, using only rules from the book, with the rule ids used. Mark them clearly
   as ours, not theirs.
The personality is the sum of the measured habits; do not add adjectives the evidence does not carry.
