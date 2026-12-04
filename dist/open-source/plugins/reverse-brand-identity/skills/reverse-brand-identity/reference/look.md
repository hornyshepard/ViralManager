# Chapter: the look (static visual identity)

The router is `../SKILL.md`.

**The goal.** A brand that already works has made hundreds of visual decisions. We find every one of them, measure
it, prove we understood it by rebuilding their own pieces blind, and only then make anything new. The bar: the
brand's own designer looks at our piece and does not feel a gap.

**Scope: static only.** The website, static ads, feed posts, carousels, stories and highlights. Video and reels are
left out. A video post counts only for its caption (the words part reads it) and never as visual evidence.

**What it is for.** A book the brand's team can work from, for a brand you work for. The book and the demo pieces stay
with you and the brand; nothing is posted for them.

**Who wins.** The person's words in the chat and their standing rules, then this skill. Inside the brand: what the
brand itself wrote down (`official`), then what it does consistently now (`decided`), then our reading
(`inferred`). The shapes of rules, statuses and eras are in `reference/rules-schema.md`: read it first.

**Paths.** Relative to the folder you work in. The skill folder is `$V`; its scripts are in `$V/scripts/`. Brand
folder: `research/<brand>/identity/` (call it `$B`). Agent briefs for this part: `agents/look/*.md`.

## Fonts in the demo pieces

Use the brand's **real font**, not a look-alike, or the proof measures the wrong thing. To get the exact font, in this
order:

1. The file the brand's own site serves: `collect_site.mjs` saves every `@font-face` file in
   `$B/corpus/site/fonts/`. This is the real font and covers most brands.
2. The font's free source if it has one: Google Fonts, Fontshare, the designer's own free release.
3. The foundry's **trial or demo version** (most foundries give one for mock-ups: same design, sometimes fewer
   characters). The detective names the foundry; download the trial from the foundry's own site.
4. A font service the brand or the person already licenses (activating it is their own step).
5. If none of these has it: write the exact name, foundry and link in the book and ask the person to drop the file
   into `$B/corpus/site/fonts/`. Until then `font_match.mjs` picks the closest font only so the proof can run, and
   the book says so.

Never fetch fonts from piracy or mirror sites: those files are where malware ships, and the agent does not download
from untrusted sources. Every demo piece says in its caption: "Demo. Production needs the brand's font licence."

## The procedure

Seven phases. Phases 3 and 4 run their agents in parallel. Every agent gets its brief file, `$B`, and the rules
schema, and writes only in its own place. Use the `Agent` tool (general-purpose) with the brief as the prompt, plus
the brand name and the paths. Agents only read, measure and write files; none of them pays, posts, logs in or
generates pictures.

### Phase 1. Official sources first (agent: `agents/look/detective.md`)

Before measuring anything, find what the brand already decided in writing: a brand book or style guide (PDF, Notion,
Frontify, Brandfolder, Zeroheight), the agency's case study (Behance, Dribbble, the agency's site, design awards),
designer and illustrator portfolios, interviews with founders or designers, the font foundry's customer page, press
kits, the Shopify or Webflow theme settings that hold their brand colours, old site versions on the Wayback Machine
(for eras), and the metadata inside their own files (PDF fonts, SVG layer names, creator tool). Output:
`$B/official.md`, each fact with its quote and link. If a full brand book turns up, it becomes the spine of the book
and the rest of the procedure checks it against practice (`drift`).

### Phase 2. Collect everything (agent: `agents/look/collector.md`, scripts)

```
python3 $V/scripts/manifest.py init $B --brand "<Name>"
node    $V/scripts/collect_site.mjs https://<site> $B --pages 25
python3 $V/scripts/manifest.py add $B <folder or files> --source <source> --owner <owner> [--channel ...] [--tag format:story]
python3 $V/scripts/manifest.py dedupe $B
python3 $V/scripts/manifest.py holdout $B --share 0.18 --seed 7
python3 $V/scripts/manifest.py stats $B
```

- Sources, static only:
  - **website**: every template (home, menu, product, about, locations, order flow, footer), desktop and phone;
  - **static ads**: images and carousels from the brand's own ad account exports, or the public Meta Ad Library page
    of the brand (one screenshot per ad, in the built-in browser); video ads are skipped;
  - **feed posts and carousels**, slide by slide, as files: the brand's own export or downloads of its posts, or
    screenshots the person takes of the brand's public profile;
  - **stories** (tag `format:story`) and **highlights**: the profile's highlight covers and the stories saved in
    them (tag `format:highlight`, `format:highlight-cover`), plus one screenshot of the profile grid (tag
    `format:grid`);
  - files the brand gives (`--source private --owner brand`).
- `manifest.py add --meta-json` takes a JSON list of {file, date, url, text, views} when the person has captions and
  dates for the files.
- Quotas before moving on: the whole site, at least 60 static social pieces (counting carousel slides) from the
  last 12 months, every static ad still running plus the last 6 months, every highlight cover. Fewer exist or were
  given? Take all and say so.

### Phase 3. Sort and see (agent: `agents/look/sorter.md`)

```
python3 $V/scripts/contact_sheet.py $B --group channel      # and --group month, --group kind
```

The sorter looks at the sheets (20 pieces each, with ids) and tags every piece: what it is (designed graphic, photo,
illustration, UI, story, carousel slide, highlight cover), owner check (reposts and collabs are not the brand),
template family, era break, and 8-12 **exemplars**: the pieces that are most "them". Tags go back with
`manifest.py tag`.

### Phase 4. Measure, one agent per attribute (parallel)

First the scripts, so every agent works from numbers:

```
python3 $V/scripts/measure_color.py  $B          # palette per piece, snapped to site tokens, shares, pairs, photo grade
python3 $V/scripts/measure_layout.py $B --ocr    # reads the words (macOS Vision), then text area, margins, alignment,
                                                 # thirds, hierarchy ratio, density; per channel, format, template
node    $V/scripts/font_match.mjs    $B          # renders each OCR'd line in every candidate font, says which matches
```

Then the measurers, each with its brief, each writing `rules.jsonl` lines (`$B/visual/rules.<attribute>.jsonl`):

| Agent | Brief | Looks at |
|---|---|---|
| Type | `agents/look/type.md` | families and files, weights, size ratios, leading, tracking, case, alignment, words per line, numerals, how prices and times are set |
| Colour | `agents/look/colour.md` | each colour's role, share of the frame, pairings, never-together, contrast habits, photo grade (warmth, saturation, light) |
| Shapes and UI | `agents/look/shapes-ui.md` | buttons (radius, stroke, padding ratio, fill, label case, states), cards, bubbles, stickers, badges, dividers, patterns, icons |
| Illustration and characters | `agents/look/illustration.md` | is there any, technique, line weight vs frame, fills, the character's proportions, poses, expressions, what it holds, where it may appear |
| Photo | `agents/look/photo.md` | subject, light, angle, crop, depth of field, surfaces and props, hands and people, how food is styled, phone vs pro camera |
| Layout and templates | `agents/look/layout.md` | grid, margins in % of the frame, safe zones, hierarchy order, density, the recurring templates and which job each does |
| Logo and marks | `agents/look/logo.md` | versions, colours, size in the frame, clear space, where it sits per format, when it is left out |
| Formats | `agents/look/formats.md` | stories (safe zones, stickers, text over photo, sequences), carousels (cover vs inner vs last slide, continuity), highlight covers (icon style, colours, names), the profile grid as a whole, ad formats |

Every rule: a measured value, the support share, at least 3 evidence ids, the counter-examples, channels, era.

**Lineage (optional).** Most brand looks borrow from a named consumer aesthetic (Y2K, Swiss, brutalist, kraft and
lowercase, and so on). If you know the aesthetic, write it as `V-LIN-*` rules: which aesthetic(s) the brand borrows
from, by which parts (palette, type, surface, layout), and what it leaves out, with the exemplars as evidence. This
gives the decider a "why". Reference galleries are for looking only: never a material, never an input to a paid
generation.

### Phase 5. Decisions, grammar, critic

- **Decider** (`agents/look/decider.md`): merges the attribute rules into a **grammar**: which template for which job,
  how elements combine, what the brand keeps constant and what it lets move, where official and practice disagree
  (`drift`), what is `retired`, what is a `gap`. Writes the "why" for each decided rule, labelled `inferred` unless
  a source states it.
- **Critic** (`agents/look/critic.md`, fresh agent, no access to the measurers' reasoning, only the rules and the
  corpus): tries to break every rule with counter-examples, re-measures a random 10% of the evidence, and lowers
  the status of any rule that does not hold. Its notes go in `checked_by` and `notes`.

### Phase 6. Blind proof (agents: `agents/look/reconstructor.md`, `agents/look/judge.md`)

The held-out pieces were never measured. For 4-6 of them the reconstructor gets only their **content** (the words,
the photo or product, the job of the piece) and the book, and rebuilds each as HTML with the brand's fonts, at the
original size. Then:

```
python3 $V/scripts/proof_compare.py $B     # palette distance, layout distance, text-box overlap, per piece and total
```

A judge agent (fresh) gets each real piece next to its rebuild in random order and says which is the original and
why. **Pass:** the judge is right on no more than 60% of pairs, and no attribute fails `proof_compare` on most
pieces. A fail sends the named attribute back to its measurer once or twice, then the proof runs again on new
held-out pieces.

### Phase 7. The book and the veto

```
python3 $V/scripts/book.py $B          # VISUAL.md, tokens.json, review.html (with the words part's VOICE.md if present)
```

The book opens with one page a designer could work from tomorrow (fonts, colours with roles, the 3-5 templates,
the 10 rules that matter most, the never list), then every rule with its evidence pictures, then gaps and drift.
Open `review.html` locally and walk the person through it. Record every yes or no with its reason in
`$B/picks.json`; a rule they reject is fixed or removed, and the reason is kept.

## After the book

- New pieces for the brand follow `VISUAL.md` and are checked against `tokens.json` in the design tool you use.
- AI pictures only for the picture part; words are set in real type on top (a design tool or HTML). Text inside
  generated images breaks (a price comes out as "€7.J5").
- Re-run phases 2-5 every few months, or when the brand clearly changes: the era rule catches it.

## What this skill never does

- Ask the brand anything on its behalf, log in to its accounts, or use a login that is not yours.
- Scrape social networks or download other people's posts.
- Pay, generate pictures or video, or post. It is free apart from Claude tokens (say roughly how many agents will run
  before phase 4: usually 10-13).
- Download fonts or files from piracy or unknown mirror sites.
- Treat a customer photo, a repost or a collab as a brand rule.
- Count a held-out piece before the proof.
