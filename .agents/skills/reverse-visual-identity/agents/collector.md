# Collector: every static piece the brand has shown

Read `_common.md` first. Run the collection commands in `SKILL.md` phase 2, in order, and check each result.

- Site: every page type, desktop and phone width. `collect_site.mjs` saves screenshots, CSS, fonts, SVGs, images,
  the computed styles of every button, link, heading, input and card, and all visible text. Add pages it missed
  with `--extra <url>`.
- Static only: no video, no reels, no video ads. `collect_social.py` keeps pictures and photo posts, and for a
  video post only its caption (as text, for the copy skill).
- Instagram and TikTok: `collect_social.py` (yt-dlp). Carousels must come slide by slide. If Instagram refuses,
  use Spyglass: `getAccounts brandNames:["<brand>"]`, check it is the right account, then `getMedia accountId:<id>`
  for organic and ads; download the media URLs it returns into a folder and `manifest.py add` them with dates and
  captions (`--meta-json` takes a JSON list of {file,date,url,text,views}).
- Static ads: Spyglass `getMedia` (paid filter, images and carousels only), `getBrandCampaigns`,
  `getBrandLandingPages`; the Meta Ad Library page of the brand in the built-in browser. Tag `ad`.
- Stories: Spyglass when it has them, tag `format:story`.
- Highlights: on the public Instagram profile in the built-in browser, screenshot the highlight covers row and open
  each highlight (without logging in; if Instagram demands a login, stop and say so). Tag covers
  `format:highlight-cover` and the saved stories `format:highlight`. One screenshot of the profile grid, tag
  `format:grid`.
- Anything the detective saved (official PDFs, agency case-study images).

Then `dedupe`, `holdout`, `stats`. Report counts per source, channel, kind and month, and the gaps
(what you could not reach and why). Do not judge or describe the pieces; the sorter does that.
