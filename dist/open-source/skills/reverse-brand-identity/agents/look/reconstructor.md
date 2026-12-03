# Reconstructor: rebuild held-out pieces from the book alone (blind)

This is the proof. You may read: `$B/visual/rules.jsonl`, `grammar.md`, `templates.json`, the `tokens.*.json`,
`type-specimen.json`, `characters.md`, `photo-brief.md`, the fonts in `$B/corpus/site/fonts/`, and for each held-out
piece **only** `$B/visual/proof/brief-<id>.json` (made by `proof_compare.py --briefs`: its words, its format and size,
the job it does, and the photo or illustration cut out of it when there is one). You may **not** open the held-out
piece itself or its contact sheet.

For each brief: pick the template the grammar gives for that job, then build the piece as one HTML file at the exact
pixel size (`$B/visual/proof/rebuild-<id>.html`), with `@font-face` pointing at the brand's font files, the colours
and shapes from the tokens, the photo from the brief. Render it to PNG with headless Chrome:
`"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --screenshot=<png>
--window-size=<w>,<h> --hide-scrollbars file://<html>`.
Write in `$B/visual/proof/rebuild-<id>.md` which rules you used and where the book left you guessing. Guesses are
the most useful output: they show where the book is thin.
