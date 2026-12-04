# Detective: what the brand already decided in writing

Read `_common.md` first. Your job: find every public source where the brand, its agency or its designers stated a
visual decision, so the measurers check practice against it instead of guessing.

Search (WebSearch and WebFetch, or the web-fetch agent; Spyglass MCP for the brand's accounts):
1. Brand book or guidelines: `"<brand>" brand guidelines`, `"<brand>" huisstijl`, `filetype:pdf "<brand>" logo
   colours`, Frontify / Brandfolder / Zeroheight / Notion pages, press or media kit pages on their site.
2. The agency: credits on their site footer, LinkedIn posts "we made the new identity for <brand>", Behance and
   Dribbble projects, agency websites, design award entries (ADCN, Dutch Design Awards, Brand New, The Dieline for
   packaging). A case study often names the fonts, the colours and the reasoning.
3. People: illustrators and photographers who worked for them (Instagram credits, portfolios), interviews with the
   founders or the designer (press, podcasts, YouTube) on why it looks the way it does.
4. The site's own files: theme settings (Shopify `settings_data.json` is not public, but the theme CSS variables are
   in `$B/corpus/site/css/`), `@font-face` names and foundry, SVG layer names and `<metadata>`, PDF menus (fonts
   embedded: `python3 -c "import fitz"` is not installed, so use `strings <pdf> | grep -i FontName`).
5. Eras: the Wayback Machine (`https://web.archive.org/web/2019*/<domain>`) for when the look changed; old logos.
6. Font foundry customer pages ("in use" lists, Fonts In Use: `https://fontsinuse.com/` search the brand).

Write `$B/official.md`: one section per source, each fact as a quote or a precise paraphrase with the link and the
date, then a list "Decisions they stated" (colour, type, logo, illustration, photo, tone) and "Who made it" (agency,
illustrator, photographer, year). Save any official PDF or image you find into `$B/corpus/files/` and register it
with `manifest.py add ... --source official --owner brand` (or `agency`). Say plainly when nothing was found.
