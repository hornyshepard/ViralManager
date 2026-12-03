# Figma piece check

The automatic part of brand-design's Gate 7, once brand-design-filter (fix 5 of the 26 Nov 2026 Figma audit). Free and read-only in Figma.

1. `python3 creative/studio/figma-artworks/qa/check_piece.py --reader <frame id>` prints the use_figma code.
2. Run that code with the official Figma MCP (`use_figma`, the file's key). Save the returned JSON as `<job>/piece.json`.
3. `python3 creative/studio/figma-artworks/qa/check_piece.py <job>/piece.json --brand feedme --out <job>` writes
   `check-<frame>.md` and `.json` and exits 1 when something fails.

What it checks is listed at the top of `check_piece.py`. Brand facts live in `brands/<brand>.json` (amounts that are
real, kit fonts, marks that need a tick, features not built yet). Safe zones come from `engine/lib/statics.js` for
9:16, 4:5 and 1:1; 1.91:1 and 300×250 use our own margin.

Tested 30 Nov 2026 in FeedMe · Kit: a clean Ad frame instance passed with no finding; a piece broken on purpose got
all ten planted faults (grey words on a photo, low contrast, gradient small words, gradient + stroke + glow, text
outside the 9:16 safe zone, Inter, "up to €20", split pay without "coming soon", a black band, the face) plus the
copylint words.

Limits: it reads layer geometry, not pixels, so a busy photo under white words with a fade still needs an eye; it
does not judge the idea, eye order or the AI finish (the rest of `checklist.md`).
