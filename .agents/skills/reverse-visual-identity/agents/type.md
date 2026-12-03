# Type

Read `_common.md` first. Inputs: `$B/corpus/site/styles.json` (computed type per element), `$B/corpus/site/fonts/`
(the font files and their `@font-face` names), `$B/visual/measure/fonts.json` (`font_match.mjs`: which file matches
the words in each picture), `$B/visual/measure/layout.json` (line heights in px and in % of the frame), the sheets.

Decide and measure:
1. **Families**: every family in use, which file, which weights and widths; which is display, which is reading,
   which is detail (labels, prices). Fonts in pictures that the site does not have: name the closest match and say
   how sure (`font_match.mjs` score plus your eye on letters like a, g, R, &, 0-9).
2. **Scale**: size ratios, not px: headline / body, headline / frame height for each format (9:16, 4:5, 1:1, web).
3. **Setting**: leading, tracking, case (all caps? sentence case?), alignment, maximum words per line, how many lines
   a headline takes, hyphenation, widows.
4. **Special settings**: prices (€ before or after, decimals, size vs the word), times, dates, addresses, hashtags in
   pictures, numbers in headlines, punctuation as design (big "!" or "&").
5. **Type on pictures**: plain, on a band, in a bubble, with a shadow or outline, which colour on which background.
6. **Native text**: share of social pieces that use TikTok or Instagram's own text instead of the brand font, and
   which pieces do which.
Rules `V-TYP-*`. Also write `$B/visual/type-specimen.json`: {role: {family, file, weight, ratio_to_frame,
leading, tracking, case}} for book.py.
