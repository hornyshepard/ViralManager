# Layout and templates

Read `_common.md` first. Inputs: `$B/visual/measure/layout.json` (`measure_layout.py`: per piece text area share,
margins in % of width and height, alignment, text blocks, thirds, hierarchy ratio, density), the template tags
from the sorter, the sheets per template (`contact_sheet.py $B --group template`).

Decide and measure:
1. **Margins and safe zones** per format: median and range in % of the frame. Is there a fixed outer margin?
2. **Grid**: columns, alignment axis (left edge, centre), how blocks line up across a carousel.
3. **Hierarchy**: the reading order (picture first? headline first?), how many levels, the size jump between them.
4. **Density**: words per piece, share of the frame with text, empty space habits.
5. **Templates**: for every template family: what job it does (price, new product, opening, quote, behind the
   scenes), its skeleton (positions in %, which element where), which colours and fonts it uses, how often, and 2-3
   evidence ids. A designer should be able to rebuild each template from your description alone.
6. **Carousels**: first slide vs inner slides vs last slide, continuity tricks (elements crossing slides), count.
7. **Format habits**: 9:16 vs 4:5 vs 1:1, where text avoids the app's UI.
Rules `V-LAY-*`. Also write `$B/visual/templates.json`: [{name, job, format, boxes:[{role, x, y, w, h}], fonts,
colours, evidence}] with boxes in % of the frame, for the reconstructor and book.py.
