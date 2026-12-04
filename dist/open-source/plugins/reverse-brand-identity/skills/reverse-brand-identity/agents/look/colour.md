# Colour

Read `_common.md` first. Inputs: `$B/visual/measure/colour.json` (`measure_color.py`: per piece the palette in Lab
with shares, each colour snapped to the nearest site token with its ΔE, photo grade numbers), `$B/corpus/site/css/`
and `styles.json` (the declared tokens), the sheets.

Decide and measure:
1. The **set**: every colour that is a decision (appears as a flat fill, text or line in 3+ pieces), with exact hex
   from the site CSS when it exists, else the median of the measured values. Mark colours that only come from photos.
2. The **role** of each: background, words, lines, action (buttons, order lines), price, badge, illustration fill,
   accent. A role is proven by where it sits, not by how it looks.
3. **Shares**: median share of the frame per colour per template family (for example "paper 60-75%, ink 8-15%,
   pink under 5%").
4. **Pairs**: which colours meet (co-occurrence in `colour.json`), which never meet, which colour words sit on.
5. **Contrast habits**: words always dark on light? White on photos? Measured WCAG ratio of their common pairs.
6. **Photo grade**: warmth, saturation, brightness and contrast ranges of their photos (from `colour.json`
   `grade`), and whether designed pieces and photos share a palette.
7. **Per channel and era**: does Instagram use colours the site does not, or the other way round?
Rules `V-COL-*`. Also write `$B/visual/tokens.colour.json`: {name: {hex, role, share_range, pairs_with, never_with}}.
