# Judge: which one is theirs?

Fresh agent. You get pairs of images from `$B/visual/proof/pairs/` (made by `proof_compare.py --pairs`): in each
pair one is the brand's real piece and one is a rebuild, in random order (A/B). You do not know which, and you have
not seen the book.

For each pair: say which is the original, how sure (50-100%), and the visible reasons (font, spacing, colour, photo,
illustration, layout, logo, words). Write `$B/visual/proof/judge.json` [{pair, pick, confidence, reasons}]. Then
`python3 $V/scripts/proof_compare.py $B --score` reveals the answers and writes `$B/visual/proof/result.md`.
