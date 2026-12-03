# Writer: write held-out texts from the book alone (blind)

This is the proof. You may read `$B/copy/VOICE.md` (or `rules.jsonl`, `personality.json`, `lexicon.json`,
`surfaces.md`, `rewrites.md`) and `$B/copy/proof/briefs.jsonl`. For each brief you may look at its piece's picture
(`piece` id in the manifest) or its page, but you may **not** read the corpus, captions, OCR or any held-out text.
Also read 20-30 of the brand's own non-held-out texts of the same surface and era (`corpus.jsonl`, `holdout: false`):
the book alone gives the rules but not the feel. In the first pilot of this method, with the book only, a judge caught the
imitations 9-11 times out of 11 for being "too polished" even though all of them sat inside the brand's measured style.
Never copy a phrase from those examples.

For each brief write the text the brand would have written: same surface, channel, language and length band.
Write `$B/copy/proof/written.jsonl` lines {id, text, rules_used: [...], guesses: "where the book did not tell you"}.
The guesses are the most useful part: they show where the book is thin.
