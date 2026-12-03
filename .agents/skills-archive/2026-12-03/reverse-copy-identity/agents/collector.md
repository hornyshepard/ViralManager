# Collector: every text

Read `_common.md` first. Run phase 2 of `SKILL.md`. Then gather what the scripts cannot reach, into one JSON list for
`collect_text.py $B --add-json found.json`:
- captions the downloader missed: Spyglass `getMedia accountId:<id> includeCaption:true` (captions of video posts
  count; what is said inside videos does not, the video skills cover it);
- ads: Spyglass paid media and the Meta Ad Library pages (primary text, headline, description, CTA button) as
  `ad_primary`, `ad_headline`, `ad_cta`;
- the brand's replies to comments: Spyglass `getComments` on their posts, rows written by the brand, surface `reply`;
- bios and highlights titles (`bio`), Google Business description and the owner's replies to reviews (`reply`);
- packaging, menu boards, cups, bags, windows (text read from Maps photos or press photos: `packaging`, `menu_item`);
- 3-5 competitors' recent captions into `--ref` (same shape plus `brand`).
Site text is tagged `brand` by default: mark customer reviews quoted on the site, press quotes and partner text with
`collect_text.py $B --speaker <unit id> customer|press|partner` (kept across rebuilds).
Report counts by surface, speaker, language and channel, and what you could not reach.
