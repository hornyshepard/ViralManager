# Formats: stories, carousels, highlights, the grid, ads

Read `_common.md` first. Static only. Use sheets per format (`contact_sheet.py $B --tag format:story`,
`--tag format:highlight-cover`, `--tag format:grid`, `--group template`) and `layout.json` per format.

1. **Stories (9:16)**: where text and stickers sit (in % of the frame, against the app's own safe zones: top 14%,
   bottom 20%), native story text and stickers vs designed frames, text over photo or on a colour ground, polls and
   link stickers (which ones, how often), how a sequence of stories runs (opener, middle, CTA frame), how often
   the logo shows.
2. **Carousels**: number of slides; the cover slide (what makes it a cover) vs inner slides vs the last slide;
   continuity tricks (an element crossing two slides, a numbered series, a repeated band); text per slide; photo
   carousels vs designed carousels.
3. **Highlight covers**: icon or photo, drawn style (line weight, filled or not), colours and background, the names
   under them (case, language, length), the order.
4. **The profile grid as a whole**: the rhythm (photo, design, photo), colour runs, whether posts are planned as a
   grid, how much of the grid is designed vs photo.
5. **Static ads**: formats used (1:1, 4:5, 9:16, 1.91:1), how they differ from organic posts (more text? price?
   logo? CTA band?), which templates are ad-only.
Rules `V-FMT-*`. Also write `$B/visual/formats.md` with one short skeleton per format, in % of the frame.
