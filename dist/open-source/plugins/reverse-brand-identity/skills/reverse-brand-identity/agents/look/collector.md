# Collector: every static piece the brand has shown

Read `_common.md` first. Run the collection commands in `reference/look.md` phase 2, in order, and check each result.

- Site: every page type, desktop and phone width. `collect_site.mjs` saves screenshots, CSS, fonts, SVGs, images,
  the computed styles of every button, link, heading, input and card, and all visible text. Add pages it missed
  with `--extra <url>`.
- Static only: no video, no reels, no video ads. For a video post keep only its caption (as text, for the words part).
- Social posts and carousels come in as files the person gives: the brand's own export or downloads of its posts, or
  screenshots of its public profile. Carousels slide by slide. Register them with `manifest.py add` and their dates
  and captions (`--meta-json` takes a JSON list of {file,date,url,text,views}). Never scrape a social network and
  never log in.
- Static ads: the brand's ad account exports if the person has them; otherwise the brand's public page in the Meta
  Ad Library, one screenshot per static ad, in the built-in browser. Tag `ad`.
- Stories: from the brand's files, tag `format:story`.
- Highlights: on the public profile in the built-in browser, screenshot the highlight covers row and open each
  highlight (without logging in; if the site demands a login, stop and say so). Tag covers
  `format:highlight-cover` and the saved stories `format:highlight`. One screenshot of the profile grid, tag
  `format:grid`.
- Anything the detective saved (official PDFs, agency case-study images).

Then `dedupe`, `holdout`, `stats`. Report counts per source, channel, kind and month, and the gaps
(what you could not reach and why, and which files to ask the brand for). Do not judge or describe the pieces; the
sorter does that.
