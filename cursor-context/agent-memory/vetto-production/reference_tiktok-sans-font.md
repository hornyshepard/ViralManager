---
name: tiktok-sans-font
description: TikTok Sans is OFL 1.1 on github.com/google/fonts (ofl/tiktoksans); Hypit needs a static cut; Hypit's open-font catalog is not installed on this Mac
metadata:
  type: reference
---

- TikTok Sans: github.com/tiktok/TikTokSans, mirrored at github.com/google/fonts `ofl/tiktoksans` (METADATA.pb says license OFL; OFL.txt has no Reserved Font Name, so modified instances may keep the name). Variable axes opsz 12-36, wdth 75-150, wght 300-900, slnt -6-0.
- Hypit takes one exact face per file (`asset:Font`), so cut static instances with fontTools `instancer.instantiateVariableFont(..., updateFontNames=True)`; Bold = wght 700, wdth 100, opsz 36, slnt 0 (202 KB). The repo keeps it as `engine/public/fonts/TikTokSans-Bold.ttf` + `TikTokSans-OFL.txt`; widths for line breaking are a table in `lib/text-looks.js`.
- Hypit's `@hypit/fonts-open` catalog (anton, bebas-neue, barlow-condensed…) lists families but its @fontsource packages are optional deps and are NOT installed in the global Hypit on this Mac, so catalog faces may fail; ship font files as assets instead.
- fontTools is not in the system Python; make a scratch venv (`python3 -m venv`, `pip install fonttools`).
- Font kit step 1.8 is built (PR #82): widths now come from `lib/font-widths.js` (scripts/font-widths.py), not a hand table. See [[font-kit]].
