# antialgorithm in Vetto

Upstream: https://github.com/mankidev/antialgorithm, commit a6392c0 (MIT, see LICENSE). SKILL.md, visuals.md and the
scripts are kept as they came, so an update is a plain copy; everything Vetto adds lives in this file.

Read this before SKILL.md. Where the two disagree, this file wins, and the person's own words and the brand's own
book win over both.

## What it is for here

The pieces you make for a brand: ad creatives, banners, statics, carousels, landing pages, hooks, captions, concepts,
campaign ideas, names. Use it when a choice is left open: the angle, the layout, the picture, the method, the hook.

Not for choices the person already made, the brand book's fixed facts, code, specs, commit messages or PR text.

## Fixed, never "the default to escape"

- **A brand's own codes.** A brand's ground colour, ink, accent and faces are the brand, not a cliché. SKILL.md's
  "cream, beige or off-white ground" warning does not apply to a brand whose book sets cream. On a branded piece, move
  only inside what is still open (layout, picture, angle, copy).
- **The native look.** Most organic content uses native TikTok or Instagram text on purpose (it reads as a person
  posting). Do not swap native captions for a "more designed" font to look less average. Apply the skill to the idea,
  the hook and the picture, not to the caption style.
- **No logo, no face, no mascot** unless the person asks for it. Never redraw, or let AI redraw, a brand's face or
  mascot.
- **Characters.** A brand's own AI characters come only from the references the brand approved. A seed's region or
  method never changes their face, hair or clothes.
- **No invented visual identity.** For a real brand, use what was found or uploaded.
- **No invented facts.** Prices, vouchers, numbers, offers and claims come from the brand. A made-up detail in a draft
  is marked as made up.

## How options are shown

- 3 options, different in kind. One may be the safe one: label it "safe". Never only safe ones.
- Under each option, one line: "The usual pick here is X. This goes to Y because <a fact about this brand, audience,
  past results or the reference>." A reason from taste in general is not a reason.
- One recommendation with its reason. The person decides and can veto.
- Remix, not copy: a reference's structure may stay, the subject becomes ours.

## Before choosing: read what was already said

- Past yes and no with their reasons (a job's `picks.json`, a studio `taste.jsonl`). A past "no" beats a seed and
  beats this skill: never bring back a move the person said no to.
- Precedents, not rules: what worked once is a precedent, not a template. That is the same idea as SKILL.md's
  "the escape becomes a default".

## Scripts

Run them in your work folder (`VETTO_HOME`, default `~/Vetto`) with one shared history, so every run sees the same
seeds and moves:

```
export ANTIALGORITHM_HISTORY=~/Vetto/antialgorithm-history.jsonl
python3 <skill dir>/scripts/seed.py visual --keep "color=colors taken from the subject's material"
python3 <skill dir>/scripts/moves.py
python3 <skill dir>/scripts/moves.py add "<brand>: banner: receipt printer method, order list as the headline"
```

- `seed.py`: only when the brief is thin. Keep the brand's fixed axes with `--keep`. For a branded piece, never let the
  seed's colour axis replace the brand's colours. Keep the region where the brand's audience lives
  (`--keep "region=the Netherlands"`); a random region is only for a joke the person asked for.
- `moves.py add`: name the move with the brand and the kind of piece first ("<brand>: carousel: ..."), never the
  content of the post.
- `check.py file.svg`: text off the edge, covered, low contrast, too small. Uses `rsvg-convert` (librsvg; on a Mac
  `brew install librsvg`). Run it with `PYTHONWARNINGS=ignore::RuntimeWarning`: numpy 2 may print harmless "divide by
  zero in matmul" lines; the result is right. Exit code 1 means problems. Put the background colour as a `<rect>`
  inside the SVG, or contrast is measured on white and black. Then look at `full.png` and `small.png` yourself: the
  script checks text, not taste.
  - Pass `--width` so that a quarter of the long side times width/W is a whole number (1080×1350: `--width 2160`;
    1080×1920 and 1200×628: their own width). Otherwise the text-only render lands half a pixel off and every text
    reads "covered 5-20%". Keep piece heights a multiple of 4.
  - librsvg draws with system fonts, not the brand's faces. Edges and overlaps are still right; widths are not.
    Measure widths with the real font files (fontTools).
  - For a landing page or any interface use `--min-text 0.6`.
- `rough.py`: only for hand-made methods (print, paint, stamps, ink). Never on a brand's logo, a character or a photo.

Talk to the person in their language; the pieces and the files in English, or the brand's market language when they
say so.
