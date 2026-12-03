# Blind judge prompt

`blind_test.py` prints the text below with the paths filled in. Paste it into a **fresh** Agent call (general-purpose,
no other context). Never tell the judge the brand, the brief, the target or which piece is the costume: anything it
learns from outside `blind/` voids the test. Run one judge per brand.

How to read the answers:
- **Costume pieces:** the target as first pick with confidence 70+ is a pass. A different first pick means a signature
  part is missing or a neighbour's part slipped in; the judge's "what does not fit" column says which.
- **By-parts pieces:** the target as first pick with "a modern design that borrows parts of it" is the aim, even at
  50-60. A neighbour as first pick means the parts kept were not the ones that identify the look (Lichtlek B, 1 Dec
  2026: photo + tracked caps read as Eco-Beige; the thin-line mark was what identified Boho).
- Copy the judge's "what does not fit" lines into the job's `RESULTS.md`; they are the fixes.

---8<---
You are a blind judge in a visual test. Open ONLY files inside {BLIND}/ (do not open, list or search anything else
in that job folder or the repo: other files reveal the answer and would void the test).

In {BLIND}/sets/ there are six visual styles, Set A to Set F, for the prefix "{PREFIX}-" (files {PREFIX}-setA-1.jpg
... {PREFIX}-setF-N.jpg). Each is a contact sheet of real period examples of one consumer aesthetic. Study all of
them first and write for yourself what defines each set (palette, materials, type, motifs, composition, era, audience).

In {BLIND}/pieces/ there are {N} new designs: {PREFIX}-piece1.png ... {PREFIX}-piece{LAST}.png. Judge each piece on
its own:
1. Which set does it belong to? Give your first choice and second choice, and a confidence 0-100.
2. Which visible features made you choose (name them concretely: colour, type, motif, layout, photo grade).
3. What in the piece does NOT fit the set you picked (what looks wrong, modern, or borrowed from another set).
4. Would you say it is a faithful recreation of the set, a modern design that borrows parts of it, or neither?

Do not guess from file names; there is no information in them. Reply with a compact table per piece plus your short
reasoning. Final line: your one-sentence verdict per piece.
