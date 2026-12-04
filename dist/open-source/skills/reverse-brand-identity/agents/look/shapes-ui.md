# Shapes and UI

Read `_common.md` first. Inputs: `$B/corpus/site/styles.json` (`buttons`, `links`, `inputs`, `cards`, `badges`
with radius, padding, border, fill, text style, shadow, hover where captured), site screenshots, SVGs in
`$B/corpus/site/svg/`, the sheets.

Decide and measure:
1. **Buttons**: every button kind (primary, secondary, text link, icon), each with its silhouette (look at the screenshots, not only the CSS: `clip`, `before` and `after` in styles.json hold cut corners, arrow ends, tabs and offset shapes), radius (px and as a share of
   height: square, slightly round, pill), stroke width and colour, padding ratio (horizontal / vertical), fill,
   label font, case and tracking, icon use, and what hover does. The words on buttons go to the copy skill; here
   only how they look.
2. **Containers**: cards, bands, bubbles, tags, stickers, badges, price tags: corner shape, stroke, fill, shadow
   (or none), the tail of speech bubbles (side, length, square or round).
3. **Lines and patterns**: dividers, borders, tiles, textures, background patterns; their colours and weights.
4. **Icons**: drawn by hand or from a set, line or filled, weight, corner style.
5. **The same shape across media**: does the site's button shape come back in social pieces and on packaging?
Rules `V-SHP-*`. Also write `$B/visual/tokens.shapes.json` with exact CSS-like values for each component.
