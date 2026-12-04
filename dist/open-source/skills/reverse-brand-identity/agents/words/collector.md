# Collector: every text

Read `_common.md` first. Run phase 2 of `reference/words.md`. Then gather what the scripts cannot reach, into one JSON
list for `collect_text.py $B --add-json found.json`:
- captions of the brand's posts, from the files and exports the person gave (captions of video posts count; what is
  said inside videos does not);
- ads: the brand's ad exports or its public Meta Ad Library page (primary text, headline, description, CTA button) as
  `ad_primary`, `ad_headline`, `ad_cta`;
- the brand's replies to comments, copied from its own public posts or an export, surface `reply` (only the brand's
  rows; never the commenters' names);
- bios and highlights titles (`bio`), Google Business description and the owner's replies to reviews (`reply`);
- packaging, menu boards, cups, bags, windows (text read from the brand's or press photos: `packaging`, `menu_item`);
- 3-5 competitors' recent captions into `--ref` (same shape plus `brand`), copied by hand from their public pages.
Site text is tagged `brand` by default: mark customer reviews quoted on the site, press quotes and partner text with
`collect_text.py $B --speaker <unit id> customer|press|partner` (kept across rebuilds).
Report counts by surface, speaker, language and channel, and what you could not reach.
