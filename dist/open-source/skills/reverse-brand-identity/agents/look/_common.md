# For every agent in reverse-brand-identity, look part

- You get: the brand name, `$B` (its `research/<brand>/identity/` folder) and `$V` (this skill's folder). Read
  `$V/reference/rules-schema.md` before anything else.
- Work only from files in `$B` and public pages. Never log in, pay, post, generate pictures, or ask the brand.
- **Find pieces only through the manifest** (`manifest.py list`), never by listing `corpus/site/images/`, `corpus/raw/` or
  `corpus/files/`: those folders also hold the held-out originals.
- **Never open or measure a piece with `"holdout": true`** in `$B/corpus/manifest.jsonl`, unless your brief is the
  proof. List pieces with `python3 $V/scripts/manifest.py list $B` (it hides held-out pieces by default).
- Static only: website, static ads, posts, carousels, stories, highlights. Never use video or video frames as
  evidence; the video skills cover video.
- Look at pictures through the contact sheets in `$B/corpus/sheets/` (20 per sheet, ids printed under each) and open
  single files with the Read tool when a detail matters. Measure with the scripts' JSON in `$B/visual/measure/`.
- Count only `owner` brand or agency pieces for rules, and only in the current era (the sorter tags it).
- A rule without numbers is not a rule. Each line: the measured value, `support` (followers / pieces where it could
  apply), `n`, at least 3 `evidence` ids for `decided`, every `counter` id, `channels`, `era`, `why` +
  `why_source`. Use ids like `V-TYP-01`, `V-COL-01`, `V-SHP-01`, `V-ILL-01`, `V-PHO-01`, `V-LAY-01`, `V-LOG-01`,
  `V-FMT-01`.
- Write only your own file: `$B/visual/rules.<your attribute>.jsonl` (one JSON object per line), plus a short
  `$B/visual/notes.<your attribute>.md` with what you saw that does not fit a rule yet.
- Be precise in the brand's own terms: "the orange #F2552C", "Grotesk Heavy at 0.9 leading", never "a bold font" or
  "playful colours".
- Finish with a 5-line report: rules written by status, the 3 strongest, the open questions, any piece you think is
  mis-tagged.
