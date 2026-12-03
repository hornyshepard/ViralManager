---
name: aesthetic-lab
description: Name a consumer aesthetic precisely (90 decoded in the CARI library, 1970s-2020s, e.g. Frutiger Aero, McBling) and rebuild it in new pieces, either as a costume (100% the look) or by parts for 2026, then prove it with two checks nobody tuned for, the numbers against all 90 galleries and a blind judge agent. Use it whenever Dumitru or Alina want a piece, a campaign, a drop or an invented brand "în estetica X", "pe vibe de Y2K / anii 90 / 2014 Tumblr", "fă-l să arate ca în 2002", "ce estetică e asta", "din ce estetică vine brandul ăsta", "fă un brand de la zero într-o estetică", "testează cât de bine am înțeles estetica", or send a picture and ask what era or look it is, even when they do not say "aesthetic". Also for a mood word hiding a period look ("cosy", "retro tech", "vintage"). Works inside brand-design-filter (it is that skill's Gate 3 done in depth) and before reverse-visual-identity's lineage step. Not for Vetto's own UI, and not for a real brand's existing look (reverse-visual-identity owns that).
---

# Aesthetic lab

The CARI library (`research/cari/`, see its `README.md`) holds 90 consumer aesthetics with every gallery picture,
measured and decoded: palette with roles, surface, filters and a photo preset, type, composition, a recipe, the
"killer move" that breaks it, its neighbours with a tell-apart test, and how it reads in 2026. This skill turns that
knowledge into pieces and checks that the pieces really read as the aesthetic.

It was built from the first run on 1 Dec 2026 (two invented brands, Duetje in Curly Girly and Lichtlek in Boho-Chic,
4/4 costume pieces named right by a blind judge). Read `reference/lessons.md` before building: it says what went
wrong and what every new run should do differently.

Who wins: the team's words in the chat, `AGENTS.md`, the team memory, the brand's own book, then this skill. The
library is knowledge, not a rule: an aesthetic is something to use on purpose, by parts, not a template.

## 1. Name the aesthetic

The precise name matters more than the decade: "Y2K" covers five different looks with different palettes and
audiences. Find the slug, then read the whole decode.

```
python3 research/cari/tools/aesthetic_lookup.py search <words>        # decodes that mention all the words
python3 research/cari/tools/aesthetic_lookup.py match <image|folder>  # nearest by numbers to a reference
python3 research/cari/tools/aesthetic_lookup.py show <slug>           # recipe, palette roles, neighbours, 2026 read
python3 research/cari/tools/aesthetic_lookup.py family <slug>         # its family and shared DNA
```

Then read, in this order:
- `research/cari/decoded/<slug>.md` in full, including any "Test notes" section (fixes from earlier runs win over
  the original decode);
- the contact sheets `research/cari/sheets/<slug>-*.jpg`, with your own eyes: the decode is a summary, the gallery is
  the evidence;
- the neighbours' tell-apart tests, and `decoded/FAMILIES.md` if you plan a hybrid;
- `press/CULTURE-2016-2026.md` and the decode's `reads_in_2026`: a look that has reached mass retail reads late.

Write the slug, the 3-5 signature elements, the palette with roles, the type classes and the killer move into the
job's brief before designing anything.

## 2. Choose costume or by parts

- **Costume** (the aesthetic at 100%): every signature element, its palette, type, filters and composition. Use it
  for period-true work (a throwback drop, a parody, a "launched in 2002" campaign), and as the first proof that the
  look is understood.
- **By parts** (the default for anything posted now): a 2026 layout that borrows named parts. Say which part comes
  from where (style from A, layout from B, palette from C), and keep **at least one identifying part**, the element
  that carries the name. Curly Girly's is the curly multicolour word; Boho-Chic's is the thin-line geometric mark.
  Without it the piece reads as the generic neighbour (Lichtlek 2026 read as Eco-Beige). If the decode does not say
  which part identifies the look, pick the signature element that no neighbour shares.

Keep the killer move out in both modes, and run each neighbour's tell-apart test against the plan.

When the team asks to *test* the library or an aesthetic, make both, for two brands, so one run shows reproduction
and usefulness side by side.

## 3. Brief, materials, build

The piece goes through `brand-design-filter` (Gates 1-8): this skill is its Gate 3 in depth. The job folder is
`creative/studio/figma-artworks/<yyyy-mm-dd>-<name>/` with `filter.md`, `sources.md`, `picks.json`.

- **Brand.** A real brand keeps its own identity first; the aesthetic is borrowed by parts. An invented brand for a
  test is marked as invented (name, product, facts), and gets a product the aesthetic's own gallery would sell, not
  the category default (antialgorithm).
- **Pictures.** Openverse, `license_type=commercial,modification`, credit lines in `sources.md` (and on the piece for
  CC BY). Generated pictures are paid: show the cost and wait for a yes. **Never** a CARI gallery image in a piece or
  as input to a generation: the gallery is reference only.
- **Fonts.** Google Fonts static TTFs in `<job>/fonts/<FamilyNoSpaces>-<weight>.ttf` (the CSS API with an old
  user agent serves one static TTF per weight). `kit.text` quotes family names that contain a number (Source Sans 3),
  which browsers otherwise drop silently. Before using one, ask which neighbour
  it is famous in (Amatic SC = Live Laugh Love).
- **Build** with `scripts/kit.py` (live SVG text, tracked text letter by letter, stickers, die-cuts, period shapes,
  photo presets, `print_finish`; for glossy-era looks `glass_orb`, `bubble`, `light_ribbon`, `gloss_pill`, `glow`,
  `orb_lens`, `frosted`, `bloom`, `aero_grade`, with SVG gradients that stay editable in Figma), one `build_<brand>.py` per brand writing `<job>/out/<piece>.html`. Worked example:
  `creative/studio/figma-artworks/2026-12-01-cari-test/build_duetje.py` and `build_lichtlek.py`.
- **Apply the decode's photo preset** to every photo and the period's own finish to every raster layer of a costume:
  grain, halftone, airbrush or scan for print eras; bloom, gloss and reflections for screen eras (Frutiger Aero has
  the lowest grain in the library, so noise would be wrong there). Read the decode's "absent on purpose" list.
- **Render** with the real fonts and look at every PNG before any check:
  `python3 .agents/skills/aesthetic-lab/scripts/preview.py <job>`. Fix overlaps, safe zones and contrast first.

## 4. Check 1: the numbers

```
python3 .agents/skills/aesthetic-lab/scripts/check_numbers.py <slug> <job>/out/png/<pieces>.png --out <job>/numbers-check.json
```

Costume: the target should rank 1-5 of 90. By parts: 10-30 is normal; 1-3 means it is still a costume. The "off the
gallery range" lines name what to fix (too warm, too dull, too dark). Numbers cannot see type, motifs or layout, so
they never pass or fail a piece on their own.

## 5. Check 2: the blind judge

```
python3 .agents/skills/aesthetic-lab/scripts/blind_test.py <job> <slug> <job>/out/png/<pieces>.png --prefix <brand>
```

It copies the contact sheets of the target and five neighbours (the decode's own neighbours first, so the test is
hard) under shuffled letters into `creative/studio/blind-tests/<brand>/`, renames the pieces, keeps the key in the job
folder, and prints the judge prompt. The blind folder has a neutral name on purpose: the judge sees the path, and a
job folder named after the aesthetic would hand it the answer (the script refuses such a path). Give
that prompt to a **fresh** Agent with nothing else: no brand, no brief, no target. **First `cd` into the blind
folder:** a new agent starts in your working directory and sees its path, and on 1 Dec 2026 a judge saw
".../2026-12-01-kraan-frutiger-aero" that way (it said so; the run was repeated from the neutral folder). One judge per brand. Then
`blind_test.py score <job> <brand>` shows the key. How to read the answers: `reference/blind-judge-prompt.md`.

## 6. Fix, then teach the library

- Fix what the judge said "does not fit", re-render, and re-run the check that failed.
- Write `<job>/RESULTS.md`: both checks as tables, the judge's own words, what the library got right, what it got
  wrong.
- Write every aesthetic-specific fix into the decode (`research/cari/decoded/<slug>.md` "Test notes (<date>)" and
  `<slug>.json` `test_notes_<yyyy_mm_dd>`), and every general lesson as a dated section in `reference/lessons.md`.
  This is how the library gets better with each run; skip it and the next run repeats the same mistakes.

## 7. Figma and the team

- If the work belongs to a project without its own page, make a new page for it (team rule, 1 Dec 2026).
- `python3 .agents/skills/aesthetic-lab/scripts/figma_svg.py <job> <scratch dir>`, then the official Figma MCP's
  `upload_assets` with `currentPageId`, one POST per SVG (the script's docstring has the exact call). Each piece lands
  with live text in its real font. Run `reference/figma-fix-weights.js` with `use_figma` (the import rounds
  every weight to Regular or Bold; the script restores Light, Medium, SemiBold from the layer names). Then, with `use_figma`: rename the frames `<Brand> · <A costum|B 2026> · <piece>`,
  lay them out one row per brand and version, and put a title and one caption per row (the brand, the parts used,
  the judge's verdict). Check with a screenshot.
- Show the team the page and the results, ask for a yes or no **with a reason**, record it in `picks.json`.

## What it never does
- Put a CARI gallery picture in a piece, or send one to a paid model.
- Pay for anything (generation, fonts, photos) without the cost and a yes.
- Present a costume as finished brand work for a real brand without saying it is a costume.
- Use an aesthetic's appropriation markers the decode flags (Boho: feathers, headdresses, "tribal" patterns).
- Tell the blind judge the answer, or let it open anything outside `blind/`.
