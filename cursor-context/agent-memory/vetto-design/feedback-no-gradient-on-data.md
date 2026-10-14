---
name: feedback-no-gradient-on-data
description: Dumitru found gradient-filled data bars "horrible" (Option A Patterns, 8 Oct 2026); Spectrum only on the primary action and the menu's current line; data in one solid validated hue; he wants execution "airy, clear, intuitive", details checked
metadata:
  type: feedback
---

Never put a gradient on data (bars, meters, counters) or on chips, cards, avatars, step bars. Spectrum (`--v-spectrum`) goes only on the page's single primary action and, at most, the current-place line in the menu. Data uses one solid, quiet hue validated with the dataviz script (Option B used `#6475bb`, oklch 58% 0.11 272, 4.4:1 on white). Low-sample rows get no stripes/hatching: move them to the end, quieter, labelled in words ("4 saves", under "Too few saves to tell").

**Why:** on 8 Oct 2026 Dumitru saw Option A's Patterns table (light-blue → violet gradient bars, hatched rows) and said "gradientul din poză e oribil", then "overall ai grijă să fie bine executat… aerat, clar și intuitiv… diavolul se ascunde în detalii". Direction was right; execution wasn't.

**How to apply:** load the `dataviz` skill before any chart, bar, meter or counter; run the validator; value at the bar tip, tabular figures, one scale, a table-view twin. For every mockup or page, check details with scripts (overflow at 375/768/1440, 44 px targets, AA contrast computed from real colours, console errors, alt, fonts, all states) and say in the notes what was checked. Related: [[option-b-2026-10-08]], [[mockup-tooling]].
