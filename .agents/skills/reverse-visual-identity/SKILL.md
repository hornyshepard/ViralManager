---
name: reverse-visual-identity
description: 'Reverse-engineer the static visual identity of a brand that already exists, to the millimetre, so Vetto can continue it without anyone at the brand feeling a gap: fonts, colour roles, shapes, buttons, illustration and characters, photo style, layouts, templates, logo use, story and carousel systems, highlight covers, and the decisions behind them. Works from public material only (site, static posts, stories, highlights, ads, press, case studies) and from files the brand gives, never by asking the brand. Ends in a visual book with evidence for every rule and a blind proof on held-out pieces. Use when Dumitru or Alina say "reverse engineer la identitatea vizuală", "fă brand book-ul lor", "înțelege brandul vizual", "cum arată brandul X", "să nu stricăm ce au", "scrape la tot ce au vizual", or before any piece for a brand that already has a look (Lebkov, Toqan restaurants, a new client). Pair it with reverse-copy-identity for the words. Not for video, a new identity (brand-design-filter) or Vetto''s own UI.'
---

# Reverse visual identity

**The goal.** A brand that already works has made hundreds of visual decisions. We find every one of them, measure
it, prove we understood it by rebuilding their own pieces blind, and only then make anything new. The bar: the
brand's own designer looks at our piece and does not feel a gap.

**Scope: static only** (Dumitru, 1 Dec 2026). The website, static ads, feed posts, carousels, stories and
highlights. Video and reels are left out: the video skills cover them. A video post counts only for its caption
(the copy skill reads it) and never as visual evidence.

**What it is for.** A showcase: we show a brand (Lebkov first) what Vetto understands about them. The book and the
demo pieces are internal or shown to the brand; nothing is posted for them.

**Who wins.** The team's words in the chat, `AGENTS.md`, the team memory, then this skill. Inside the brand: what the
brand itself wrote down (`official`), then what it does consistently now (`decided`), then our reading
(`inferred`). The shapes of rules, statuses and eras are in `reference/rules-schema.md`: read it first.

**Paths.** Relative to the Vetto main checkout (`/Users/dumitrubabara/Downloads/ViralManager`). Scripts are in
`.agents/skills/reverse-visual-identity/scripts/` (call it `$V`). Brand folder: `research/<brand>/identity/` (call
it `$B`). Agent briefs: `agents/*.md` in this folder.

## Fonts in a showcase

The showcase must use **the same font**, not a look-alike (Dumitru, 1 Dec 2026). The licence is the brand's
business later: Vetto's MCP will require a font licence upload before any content is distributed. To get the
exact font, in this order:

1. The file the brand's own site serves: `collect_site.mjs` saves every `@font-face` file in
   `$B/corpus/site/fonts/`. This is the real font and covers most brands.
2. The font's free source if it has one: Google Fonts, Fontshare, the designer's own free release.
3. The foundry's **trial or demo version** (most foundries give one for mock-ups: same design, sometimes fewer
   characters). The detective names the foundry; download the trial from the foundry's own site.
4. Adobe Fonts, if the team's Creative Cloud has it (activating is the team's own step).
5. If none of these has it: write the exact name, foundry and link in the book and ask the team to drop the file
   into `$B/corpus/site/fonts/`. Until then `font_match.mjs` picks the closest font only so the proof can run, and
   the book says so.

Never fetch fonts from piracy or mirror sites: those files are where malware ships, and the agent does not download
from untrusted sources. Every demo piece says in its caption: "Demo. Production needs the brand's font licence."

## The procedure

Seven phases. Phases 3 and 4 run their agents in parallel. Every agent gets its brief file, `$B`, and the rules
schema, and writes only in its own place. Use the `Agent` tool (general-purpose) with the brief as the prompt, plus
the brand name and the paths. Agents only read, measure and write files; none of them pays, posts, logs in or
generates pictures.

### Phase 1. Official sources first (agent: `agents/detective.md`)

Before measuring anything, find what the brand already decided in writing: a brand book or style guide (PDF, Notion,
Frontify, Brandfolder, Zeroheight), the agency's case study (Behance, Dribbble, the agency's site, design awards),
designer and illustrator portfolios, interviews with founders or designers, the font foundry's customer page, press
kits, the Shopify or Webflow theme settings that hold their brand colours, old site versions on the Wayback Machine
(for eras), and the metadata inside their own files (PDF fonts, SVG layer names, creator tool). Output:
`$B/official.md`, each fact with its quote and link. If a full brand book turns up, it becomes the spine of the book
and the rest of the procedure checks it against practice (`drift`).

### Phase 2. Collect everything (agent: `agents/collector.md`, scripts)

```
python3 $V/scripts/manifest.py init $B --brand "<Name>"
node    $V/scripts/collect_site.mjs https://<site> $B --pages 25
python3 $V/scripts/collect_social.py $B --url https://www.instagram.com/<handle>/ --source instagram --max 120
python3 $V/scripts/collect_social.py $B --url https://www.tiktok.com/@<handle> --source tiktok --max 80
python3 $V/scripts/manifest.py add $B <folder or files> --source <source> --owner <owner> [--channel ...] [--tag format:story]
python3 $V/scripts/manifest.py dedupe $B
python3 $V/scripts/manifest.py holdout $B --share 0.18 --seed 7
python3 $V/scripts/manifest.py stats $B
```

- Sources, static only:
  - **website**: every template (home, menu, product, about, locations, order flow, footer), desktop and phone;
  - **static ads**: images and carousels in the Meta Ad Library and Spyglass (`getMedia` paid, `getBrandCampaigns`);
    video ads are skipped;
  - **feed posts and carousels**, slide by slide (Instagram, TikTok photo posts); `collect_social.py` keeps the
    pictures and only the caption of a video post;
  - **stories** (Spyglass when it has them; tag `format:story`) and **highlights**: the profile's highlight covers
    and the stories saved in them (tag `format:highlight`, `format:highlight-cover`), plus one screenshot of the
    profile grid (tag `format:grid`), taken in the built-in browser on the public profile;
  - files the brand gives (`--source private --owner brand`).
- When Instagram blocks yt-dlp, take the pieces from Spyglass (`getMedia` with the brand's id) and add the files.
- Quotas before moving on: the whole site, at least 60 static social pieces (counting carousel slides) from the
  last 12 months, every static ad still running plus the last 6 months, every highlight cover. Fewer exist? Take
  all and say so.

### Phase 3. Sort and see (agent: `agents/sorter.md`)

```
python3 $V/scripts/contact_sheet.py $B --group channel      # and --group month, --group kind
```

The sorter looks at the sheets (20 pieces each, with ids) and tags every piece: what it is (designed graphic, photo,
illustration, UI, story, carousel slide, highlight cover), owner check (reposts and collabs are not the brand), template family,
era break, and 8-12 **exemplars**: the pieces that are most "them". Tags go back with `manifest.py tag`.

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
| Type | `agents/type.md` | families and files, weights, size ratios, leading, tracking, case, alignment, words per line, numerals, how prices and times are set |
| Colour | `agents/colour.md` | each colour's role, share of the frame, pairings, never-together, contrast habits, photo grade (warmth, saturation, light) |
| Shapes and UI | `agents/shapes-ui.md` | buttons (radius, stroke, padding ratio, fill, label case, states), cards, bubbles, stickers, badges, dividers, patterns, icons |
| Illustration and characters | `agents/illustration.md` | is there any, technique, line weight vs frame, fills, the character's proportions, poses, expressions, what it holds, where it may appear |
| Photo | `agents/photo.md` | subject, light, angle, crop, depth of field, surfaces and props, hands and people, how food is styled, phone vs pro camera |
| Layout and templates | `agents/layout.md` | grid, margins in % of the frame, safe zones, hierarchy order, density, the recurring templates and which job each does |
| Logo and marks | `agents/logo.md` | versions, colours, size in the frame, clear space, where it sits per format, when it is left out |
| Formats | `agents/formats.md` | stories (safe zones, stickers, text over photo, sequences), carousels (cover vs inner vs last slide, continuity), highlight covers (icon style, colours, names), the profile grid as a whole, ad formats |

Every rule: a measured value, the support share, at least 3 evidence ids, the counter-examples, channels, era.

**Lineage (the CARI library, free).** Most brand looks borrow from a named consumer aesthetic. (To build new pieces in that
aesthetic and test them, see the `aesthetic-lab` skill.) Measure the exemplars
the same way the 90 CARI aesthetics were measured and list the closest ones:

```
python3 research/cari/tools/aesthetic_lookup.py match $B/<exemplars folder> --top 8
python3 research/cari/tools/aesthetic_lookup.py show <slug>      # recipe, palette roles, tell-apart tests
python3 research/cari/tools/aesthetic_lookup.py search kraft lowercase
```

The numbers only shortlist; confirm by eye against `research/cari/decoded/<slug>.md` and its contact sheets, and use
each decode's neighbour tests to pick between close ones. Write the result as `V-LIN-*` rules: which aesthetic(s)
the brand borrows from, by which parts (palette, type, surface, layout), and what it leaves out. This gives the
decider a "why" with evidence, and the brand's place on the family map (`research/cari/decoded/FAMILIES.md`).
Library index and rules of use: `research/cari/README.md`. The CARI gallery is for reference only: never a
material, never a reference image for a paid generation.

### Phase 5. Decisions, grammar, critic

- **Decider** (`agents/decider.md`): merges the attribute rules into a **grammar**: which template for which job,
  how elements combine, what the brand keeps constant and what it lets move, where official and practice disagree
  (`drift`), what is `retired`, what is a `gap`. Writes the "why" for each decided rule, labelled `inferred` unless
  a source states it.
- **Critic** (`agents/critic.md`, fresh agent, no access to the measurers' reasoning, only the rules and the
  corpus): tries to break every rule with counter-examples, re-measures a random 10% of the evidence, and lowers
  the status of any rule that does not hold. Its notes go in `checked_by` and `notes`.

### Phase 6. Blind proof (agents: `agents/reconstructor.md`, `agents/judge.md`)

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
python3 $V/scripts/book.py $B          # VISUAL.md, tokens.json, review.html (with reverse-copy-identity's VOICE.md if present)
```

The book opens with one page a designer could work from tomorrow (fonts, colours with roles, the 3-5 templates,
the 10 rules that matter most, the never list), then every rule with its evidence pictures, then gaps and drift.
Show `review.html` (publish it as a private Artifact if the team wants a link). Record every yes or no with its
reason in `$B/picks.json`; a rule the team rejects is fixed or removed, and the reason is kept.

## After the book

- New pieces for the brand go through `brand-design-filter`, with Gate 1 reading `VISUAL.md` and Gate 7 checking
  against `tokens.json` (add `creative/studio/figma-artworks/qa/brands/<brand>.json` from it).
- AI pictures only for the picture part; words are set in real type on top (Figma or HTML). Text inside generated
  images breaks (Lebkov test, 1 Dec 2026: "€7.J5").
- Re-run phases 2-5 every few months, or when the brand clearly changes: the era rule catches it.

## What this skill never does

- Ask the brand anything, log in to their accounts, or use a login that is not ours.
- Pay, generate pictures or video, or post. It is free apart from Claude tokens (say roughly how many agents will run
  before phase 4: usually 10-13).
- Download fonts or files from piracy or unknown mirror sites.
- Treat a customer photo, a repost or a collab as a brand rule.
- Count a held-out piece before the proof.
