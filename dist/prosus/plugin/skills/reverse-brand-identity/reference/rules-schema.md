# Rules, evidence and status (shared by both identity skills)

Both parts of `reverse-brand-identity` (look and words, once the skills `reverse-visual-identity` and
`reverse-copy-identity`) write their findings in the same shape, so one
book page can show both and a later check can read both.

## The brand folder

```
research/<brand>/identity/
  corpus/
    manifest.jsonl        one line per piece (see below), written by scripts/manifest.py
    files/                every downloaded or uploaded file, named <id>.<ext>
    site/                 collect_site.mjs output (pages, styles.json, fonts/, css/, text.json)
    sheets/               contact sheets for the vision agents
  official.md             what the brand itself decided, found by the detective (quotes + links)
  visual/
    measure/              script output (colour.json, layout.json, fonts.json, ...)
    rules.jsonl           every visual rule
    proof/                blind reconstruction and its scores
    VISUAL.md             the book (written by scripts/book.py, then edited by hand where needed)
    tokens.json
  copy/
    corpus.jsonl          one line per text unit, written by collect_text.py
    measure/              textstats.json, keyness.json, ...
    rules.jsonl           every copy rule
    proof/
    VOICE.md
  review.html             one page with both books and their evidence, for the team
  picks.json              the team's yes / no on rules, with reasons
```

## A manifest line (a piece)

```json
{"id":"ig-0042","kind":"image","source":"instagram","channel":"instagram","url":"https://...","date":"2026-09-14",
 "owner":"brand","format":"4:5","w":1080,"h":1350,"file":"corpus/files/ig-0042.jpg","text":"caption...",
 "lang":"en","holdout":false,"tags":["designed","template:price-bubble"],"era":"2025-2026","meta":{"views":11900}}
```

- `kind`: image, page (a site screenshot), text (for example the caption of a video post, kept for the copy
  skill), pdf, svg, font. Static only: no video or video frames.
- `source`: official, site, instagram, tiktok, meta_ads, google_ads, maps, press, packaging, private (files the brand
  gave us), wayback.
- `owner`: who made it. `brand` (their own work), `agency` (made for them, credited), `customer` (UGC, reviews,
  Maps photos), `press`, `partner` (collabs). **Only `brand` and `agency` pieces make rules.** Customer and press
  pieces are evidence of how the brand lives (signage, packaging in real light) and of how people talk about it.
- `holdout`: true for the 15-20% kept aside for the blind proof. Nobody measures them before the proof.

## A rule line

```json
{"id":"V-COL-03","skill":"visual","attribute":"colour","rule":"Pink #E50051 appears only on the one action of a piece (button, order line, price tag).",
 "value":{"hex":"#E50051","role":"action","max_per_piece":1},
 "status":"decided","support":0.86,"n":43,"evidence":["site-home","ig-0042","ig-0051"],"counter":["ig-0007"],
 "channels":["site","instagram"],"era":"2025-2026","why":"Inferred: pink is kept for 'order', so it reads as the way in.",
 "why_source":"inferred","by":"colour-agent","checked_by":"critic","notes":""}
```

### Status, from strongest to weakest

| status | meaning | what we do with it |
|---|---|---|
| `official` | the brand wrote it down (brand book, guide, agency case study, interview quote) | follow it; if practice differs, flag `drift` |
| `decided` | seen in at least 70% of the relevant pieces of the current era, in 2 channels or more; or in one channel when it is the brand's only channel with designed pieces and the rule holds on 90% of 15+ pieces | follow it like an official rule |
| `frequent` | 40-70%, or one channel only | a default with room; say when we leave it |
| `option` | 15-40%, used on purpose for some jobs | allowed, name the job it is for |
| `accident` | under 15% or a single piece | not a rule; never copy it as the brand |
| `drift` | official says X, current pieces do Y | show both to the team; continuity follows current practice until they say otherwise |
| `retired` | was decided in an older era, gone in the current one | never bring it back without a yes |
| `gap` | the brand has no answer (never did a price promo, never did a carousel) | we may propose; it is marked "new" and waits for a yes |

- `support` = pieces that follow the rule / pieces where the rule could apply (not all pieces).
- At least **3 evidence ids** for `decided`, and every counter-example listed. A rule with no numbers is a guess,
  not a rule.
- `why_source`: `official` (quoted), `stated` (they said it somewhere, link in notes) or `inferred` (our reading,
  always labelled so).

## Eras

Brands change. Before counting, split the pieces by date and look for a break: a new font, a new palette, a new
logo, a new speaker. The **current era** is the latest stretch where the main rules hold together. Rules are counted
in the current era only; older rules become `retired`. The site and packaging may lag behind social, or lead it:
say which.

## Not asking anyone

The method is built so that no one at the brand has to answer a question. Where a fact is missing, the order is:
official sources found in public, then measurement on many pieces, then a labelled inference, then `gap`. Files the
brand chooses to give us (`source: private`) enter the same pipeline and simply count as stronger evidence.
