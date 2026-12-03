# Lessons from real runs

Add a dated section after every run, and write the aesthetic-specific fix into that aesthetic's decode as well
(`research/cari/decoded/<slug>.md` "Test notes" + `.json` `test_notes_<date>`), so the next build starts from it.

## 1 Dec 2026: Duetje (Curly Girly) and Lichtlek (Boho-Chic)
Job: `creative/studio/figma-artworks/2026-12-01-cari-test/` (brief `filter.md`, builds `build_*.py`, results
`RESULTS.md`). Figma: STUDY, page "CARI test · Duetje + Lichtlek". Dumitru: "e bine rezultatul".

| Piece | Numbers rank | Blind judge |
|---|---|---|
| Duetje costume ×2 | 1/90 | Curly Girly 85 |
| Duetje 2026 ×2 | 22-23 | Curly Girly, "borrows", 55 |
| Lichtlek costume ×2 | 11-19 | Boho-Chic 92, 88 |
| Lichtlek 2026 ×2 | 4-15 | Eco-Beige 30 (wrong) |

What it taught, for every aesthetic:
1. **The measured palette is the faded one.** Gallery images are old scans and screenshots, so their colours are
   duller than the printed original. For a costume, push to the print-intent colours (the decode's test notes give
   them where known), and keep the measured ones only for a deliberately "found" look.
2. **Add the period finish.** Airbrush, halftone, print grain, scan softness. Flat clean vector gives a pastiche away
   at once (judge: "vector too clean"). `kit.print_finish()`.
3. **Check the photo grade against the gallery's warm/cool share.** A preset that removes every cool tone reads
   "muddy" (Golden Fade v1: 99-100% warm vs 81% in the gallery). `check_numbers.py` flags it; `kit.golden_fade_v2`.
4. **A font can carry the wrong aesthetic.** Amatic SC pulled Boho toward Live Laugh Love. Before using a font, ask
   which neighbour it is famous in.
5. **By parts: keep the identifying part, not the pleasant one.** Each look has one or two parts that carry its name
   (Curly Girly: the curly multicolour word; Boho: the thin-line geometric mark). Keep at least one; the rest can be
   2026. Without it the piece reads as the generic neighbour.
6. **Numbers and eyes disagree on purpose.** Numbers see colour, light and density; the judge sees type, motifs and
   layout. A costume that ranks 11-19 can still be named at 90. Trust the judge, use the numbers to find which colour
   or grade is off.

Craft notes that held:
- Text as SVG `<text>` with the Google family name lands as live text in Figma; tracked lines go letter by letter
  (`kit.text(track=...)`), because Figma drops letter-spacing.
- Clips, masks and filters do not survive the import: bake them into the picture (`kit.sticker`, `kit.heart_mask`).
- Openverse with `license_type=commercial,modification`; CC BY photos need the credit line on the piece or in
  `sources.md` (the B Lichtlek pieces carried it small in the corner).
- Official Figma MCP route (`figma_svg.py` + `upload_assets`) works on any page of any file; the DesignAgent bridge
  cannot make pages and jumps between open files.

## 1 Dec 2026 (afternoon): kraan (Frutiger Aero), first run of the skill itself
Job: `creative/studio/figma-artworks/2026-12-01-kraan-frutiger-aero/`. Figma: STUDY, page "kraan · Frutiger Aero test".

| Piece | Numbers rank | Blind judge (clean round) |
|---|---|---|
| Costume post | 1/90 | Frutiger Aero 92, faithful |
| Costume story | 5 | Frutiger Aero 85, faithful |
| 2026 post | 3 (v1: 5) | Frutiger Aero 55, borrows (v1: 35, "barely") |
| 2026 story | 27 | Frutiger Aero 60, borrows |

7. **Everything inside a costume is period.** A flat 2013+ map inside a glossy 2008 phone gave the piece away.
8. **By parts: object + strategy.** The identifying object alone over an unrelated photo reads as a sticker. Add the
   look's strategy (the decode's "strategy only" line: Aero = technology wrapped in clean nature).
9. **The finish comes from the decode.** Print eras get grain or halftone; screen eras (Aero, Y2K) get bloom, gloss,
   reflections, and noise would be wrong. Read "absent on purpose".
10. **Keep the judge blind to paths.** A new agent sees your working directory; `cd` into the neutral blind folder
    before you start it. The project memory index (loaded into every agent) also lists aesthetic names; judges so far
    said they ignored it, but keep the prompt's "ignore outside hints" line.
11. **Numbers rank by-parts pieces badly in both directions.** Cool grey scored "close" while reading as nothing; use
    the judge for B pieces.

Tooling fixed in this run: quoted font families with digits (kit.ff), weight restore after Figma import
(`figma-fix-weights.js`), neutral blind folder (`blind_test.py`), static Google TTFs per weight, gloss kit (glass_orb,
bubble, light_ribbon, gloss_pill, glow, orb_lens, frosted, bloom, aero_grade).
