# A brand's own audience: what changes when the culture is "the people around one brand"

From `reverse-engineer-marketing` part 2 (https://github.com/dansugc/reverse-engineer-marketing, MIT; first run
1 Dec 2026 on a pilot app). The lens, the `notes.md` sections, the `profile.md`
sections and the avatar card are the ones in `reading.md` and `lens.md`; this file adds only what a brand run needs on
top of them. Read it in steps 2-6 when the run has a brand.

## What a brand run reads

From direction 1 (`research/<brand>/market-brand/market-brand.json`, or the research stage's market-brand part),
never from memory:
- the brand's **own posts** with the most comments, shares and saves, on accounts that passed direction 1's check
  (`market_brand.strangers` lists the ones that did not: read none of them). TikTok first: comments and save/share
  counts are public; Instagram shows likes and the first comments only;
- its **longest-running and newest ads** (`ad_messages`, `market_brand.playbook.winners`, `ads_aim_at`): who the
  brand aims at;
- the **app reviews** (`market_brand.reviews.files`, under `research/<brand>/market-brand/raw/`) and the **Reddit
  threads** that name it: people speaking unprompted. For an app, the reviews are the comments: on the pilot app they carried
  the whole reading when the social accounts were closed;
- optional, 2-4 posts from **creators or the category** that the comments point to (where this audience also lives).
  These are culture posts: they can share the run with the culture segments.

10-15 pieces, spread across formats (flat-lay, talking head, carousel, meme, ad) and stances (earnest, ironic,
complaint). Codes: `p01…` posts, `a01…` ads, `r01…` threads and reviews. Ads and reviews are not downloaded again:
`fetch_posts.mjs` skips `a`/`r` rows and store or ad-library platforms. In `avatars.json` they are `posts` entries
with their `platform` (`meta_ads`, `google_play`, `app_store`, `reddit`), no `meta`, and evidence `src` `ad` or
`review`.

## `notes.md` for ads and reviews

- Ads (`aNN`): the text, the hook, how long it runs, languages and countries, the offer, who it pictures.
- Threads and reviews (`rNN`): who writes, what they compare the brand with, the words they use, what made them try
  or quit. Reviews in bulk: count themes with a keyword script (say they are keyword counts), and quote 6-12 short
  ones with stars and date.

## Two extra `profile.md` sections

- **Aimed at vs showed up**: a short table, the ads' audience (from `ads_aim_at`) against the commenters' and
  reviewers' audience, with evidence. **Test the gap against time** before trusting it: count the reviews or comments
  written **after** the ads started (the pilot app: 12 of 19 ads aimed at parents, 1 of 169 reviews since they started was a
  parent). Say plainly what in the brand's own ads would read as cringe to the people who showed up.
- **Segments (3-5)**: people in a situation, not age ranges. Each: `name` (memorable, "Sunday-night overthinkers"),
  `who`, `pain` (their words, a quote), `trigger` (the moment they act), `where` (channels and communities seen),
  `alternative` (what they do today instead; competitors and substitutes come from direction 1, not new research),
  `rests_on` (piece codes), `aimed_at_today` (yes / partly / no, with the ad). Little overlap; if the evidence carries
  only two, write two and say why.

A section with no evidence (the uniform, when nobody is pictured, as on the pilot app) says "not seen" and what would fill it;
never fill it from imagination.

## Two extra avatar-card fields

- **Them and the brand**: how they meet it (which channel from direction 1's playbook), what would make them buy, what
  stops them, the ad or post that would reach them.
- **Cringe for them** names the brand's own pieces that would make them scroll away.

## Closed doors

Instagram shows a login wall, Reddit is blocked in both browsers here, a TikTok may not exist: never log in or get
around it. Write it under "what we do not know yet" with the way the team could check (their own login, Spyglass after
a yes, REM's paid Reddit comments after a yes).
