# Sorter: what each piece is, and which pieces are most "them"

Read `_common.md` first. Make sheets with `contact_sheet.py $B --group channel` and `--group month`, look at every
sheet, and tag every non-held-out piece with `manifest.py tag $B <id> <tag> [<tag>...]`:

- kind of work: `designed` (type and layout made by a designer), `photo`, `illustration`, `ui`, `native-text`
  (a photo with the app's own text), `meme`, `ugc-repost`, `collab`; and the format if the collector did not tag
  it: `format:post`, `format:carousel-slide`, `format:story`, `format:highlight`, `format:highlight-cover`, `format:ad`.
- template family: `template:<short-name>` when the same layout comes back (price bubble, quote card, menu grid,
  product on colour, character speech bubble). Name families by what they do.
- `exemplar`: the 8-12 pieces that are most clearly this brand. These anchor the book and the proof.
- era: look at the sheets by month for a break (new font, palette, logo, illustration style, photographer). Write
  the break dates in `$B/visual/notes.eras.md` and tag every piece `era:<label>` (`manifest.py tag-era $B
  --breaks 2025-03-01,...` does it by date).
- `not-brand` for reposts, customer photos shown as content, partner pieces in a partner's style.

Report: counts per tag, the template families with 2 example ids each, the eras with what changed, the exemplars.
