# What the market does: copy and visual (optional layer, step 5b)

Added 15 Dec 2026 at Dumitru's ask: the culture run should also say what the market does, on both sides of a piece,
the **words** (copy) and the **look** (visual), and set it against how the audience really talks and looks. Culture
tells us who the people are; this layer tells us what everyone already tries on them, so the team can copy what works,
avoid what everyone does, and find the open ground.

"The market" is three rings. Name which ones a run read.
1. **Direct competitors and substitutes**: the ads and organic posts of the accounts direction 1 ticked.
2. **The category**: brands and creators selling anything to this segment on the same channels (a food app reads
   food, delivery, coupons; a tarot app reads astrology, journaling, wellness).
3. **The culture's own accounts**: the posts that already won with this audience (the culture groups of this run).
   These are the audience's own copy and look, the yardstick for the other two rings.

## Where the material comes from (free first)

- Ads and competitor posts: **direction 1's files** (`ad_messages`, `playbook.winners`, `competitors`, the ad
  library pulls). Take from them, never from memory. If direction 1 has not run, say so and offer it; do not scan or
  fetch ads from here (that is direction 1's cost).
- Category and culture posts: the same `selection.tsv` and `raw/` flow as step 3-4 (`fetch_posts.mjs`), a group
  named `market/` for rings 1-2 (organic posts of competitors and category creators), the culture groups for ring 3.
  Aim for **12-20 pieces**, at least 5 of them ads that run 30+ days (a long-running ad is a paid vote), spread across
  formats and across at least 5 different accounts, so one account's habit is not read as the market's.
- Spyglass (`getMedia`, `getBrandMediaInsights`, `getBrandCampaigns`) and treg are paid: cost and a yes first.

## What to read on every piece, copy side

One row per piece in `market/copy.tsv` (code, ring, account, platform, format, running days or views, then):
- **Hook**: the first words or the first line on screen, exactly, and its type (question, claim, number, "POV",
  confession, command, name-drop, shock, social proof, "stop doing X").
- **Promise**: what the viewer gets, in one line, and whether it is a feature, an outcome, a feeling or an identity.
- **Proof**: what backs it (number, demo, testimonial, creator, press, none).
- **Offer and CTA**: price, trial, voucher, "link in bio", download, none; where it sits (start, end, caption).
- **Voice**: person (I / you / we / third), register (native slang, plain, brand voice, corporate), language and
  code-switching, punctuation and emoji habits, length in words.
- **Angle**: the tension it plays on (the culture's core tension if one is named in `profile.md`).
- **Words it shares with the audience**: terms from the audience's own `Words` list that the piece uses, and terms it
  uses that the audience never does (the brand-speak list).
- **Evidence labels** as everywhere: `[ad]`, `[caption]`, `[on-screen]`, `[audio]`, `[data]`, `[guess]`.

## What to read on every piece, visual side

One row per piece in `market/visual.tsv` (open the frames and slides as images, one frame is not enough; for a video
read the first frame, a middle frame and the last):
- **Format and build**: static, carousel, talking head, screen recording, UGC, skit, product shot, flat-lay, meme,
  text-only, motion graphic; build letter from `references/format.md` when it fits.
- **First frame**: what is in it, what text, where the eye goes, how long before the first cut.
- **People**: none, creator, actor, customer; age and look in a word; face in the first second or not; eye contact.
- **Palette**: name the 3-4 dominant colours, and whether the piece is in the brand's colours or the platform's
  (native).
- **Type**: native TikTok/IG font, serif, hand-written, Notes app, brand font; size and placement; captions burned in.
- **Light and place**: room, daylight, ring light, studio, outdoors; phone-shot or produced.
- **Edit**: cuts per 10 s (count, do not guess), zooms, stickers, sounds (trend sound, voice-over, music, none).
- **Look-and-feel register**: lo-fi human, polished brand, AI-made, stock; the **human-crafted vs produced** call,
  with what shows it (the team's rule: most content should read native, see memory `human-crafted-native-look`).
- **Logo and product**: when they appear (never, end card, whole time).

Count cuts and frames with the `video-study` skill when a clip is worth it; otherwise count by hand and say so. Never write a number you did not count.

## Reading the market: the five outputs

Write `market/moves.md` (300-500 lines is plenty; depth over length), with these sections, each claim carrying its
piece codes and an evidence label:

1. **What everyone does (the default)**: the 4-8 hooks, promises, voices, palettes, formats and edit habits that show up
   in at least a third of the pieces. Give the share ("9 of 14 ads open with a question"). This is the sea the brand
   would swim in; copying it makes the brand invisible.
2. **What the winners do differently**: only from pieces with proof of winning (ads running 60+ days, posts well above
   their account's median, the culture ring's top posts). Which of the defaults they keep, which they break. Winners
   in ring 1 and 2 are compared with the culture's own winners in ring 3: the closer a market piece is to the
   culture's own, the more it earns.
3. **Market vs audience (copy)**: the brand-speak list against the audience's `Words`: what the market says that the
   audience never says (cringe for them), and what the audience says that no one in the market says (open words).
   Feed `aimed_vs_showed_up` with this when there is a brand.
4. **Market vs audience (visual)**: the market's palette, type, light, people and edit against the audience's `Look`
   in `profile.md`: where the market looks produced and the audience looks native, which looks only the audience owns.
5. **Open ground and moves to test**: 3-6 gaps (a promise, a voice, a face, a look, a format nobody uses that the
   audience already makes for itself), each with the evidence on both sides and one cheap test (organic piece first,
   a small paid test only with a cost and a yes). A gap with evidence on one side only is a guess, labelled `[guess]`.

Keep **taste with the team**: this section recommends, it does not decide. Every pick is a proposal the team can veto,
and what it vetoes goes into `limits`.

## Rules for this layer

- **Pattern, not copy.** The point is to read how the market is built, not to reproduce a competitor's piece. A move
  that only works as a copy goes under "not ours".
- **Ads aim at, they do not show up.** An ad is what a brand wants; the culture ring and the comments say what
  landed. Do not read ad copy as the audience's voice.
- **Ethics and honesty** as in SKILL.md: public material only, logged out, quotes under 15 words, no commenter handles.
  A competitor's brand name is allowed here (it is the brand's own public output); private people are not.
- **Dated.** Market looks and hooks age in weeks, like fast culture. Date the page; mark each default as fast or slow.
- **Freshness of ads**: the ad library shows the running period, not the results. A long run is a hint, not proof of
  profit; say so.

## `avatars.json`: the `market_moves` block

Short form only (the long text stays in `market/moves.md`):

```json
"market_moves": {
  "rings": ["competitors", "category", "culture"],
  "pieces_read": 16, "ads_read": 8, "accounts": 7,
  "defaults": [{"what": "opens with a question", "share": "9 of 14 ads", "kind": "copy", "pace": "fast", "src": ["a03","a05"]}],
  "winners_break": [{"what": "no logo before 3 s", "src": ["a07"]}],
  "gap_copy": [{"market_says": "…", "audience_says": "…", "src": ["a03","c12"]}],
  "gap_visual": [{"market_looks": "…", "audience_looks": "…", "src": ["a04","p02"]}],
  "open_ground": [{"gap": "…", "evidence": ["…"], "test": "one organic piece first", "confidence": "medium"}],
  "files": {"moves": "market/moves.md", "copy": "market/copy.tsv", "visual": "market/visual.tsv"}
}
```

`vetto_block.py` copies it into `culture_audience.market_moves` unchanged into the block saved to Vetto's research stage.

## What the first test showed (iFood Brasil, 15 Dec 2026, for Toqi)

Run on iFood's official TikTok (84 posts read of 280 seen), 22 live Meta ads and 12 posts around the brand. Lessons for the method:
- **Read the whole year, not the latest posts.** The first 12 posts (Oct-Dec) were the tail after a World Cup campaign that held 46% of the year's views (counted on descriptions). Page the account first, count themes on descriptions, then pick what to read (top posts plus an even sample over time).
- **treg pages an account**: `tikhub.x.tiktok-app-v3-fetch-user-post-videos` with `unique_id` and `max_cursor` (from the previous answer's `max_cursor`), 20 videos a call, 0.001 USD each: 280 videos cost about 0.02 USD. Find the right handle with a search call first (`@ifoodbrasil`, not `ifood`).
- **Meta Ad Library** works logged out in the built-in browser (page search by advertiser, then `view_all_page_id`); it rate-limits fast, so wait and do not reload in a loop. Ad texts can be read from the page; the pictures cannot be saved to disk (the page blocks it), so read them on screen and say so.
- **Two readers see different things**: ring 1 (the brand) says what it posts, ring 3 (the people around it) says what the culture is. Read both, and show the team examples they can open (thumbnail and link), not only counts.
- **Culture-only runs** keep the layer to cultural findings (who may joke about whom, vocabulary, rituals present and absent); the copy and visual tables stay as working files and are not shown as takeaways.
- **Counts on comments are samples** (the fetched set, not the thread), and small sets (under 10 comments) carry no pattern. Say it on the page.
