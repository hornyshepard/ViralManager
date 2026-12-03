---
name: trend-jacking
description: 'The full trend-jacking cycle for any brand and any content: find what already works (trends, sounds, games, memes, creator formats, culture moments), decode its shell and its slots, test if the brand fits inside the mechanic, write the brand version (beats to the second, on-screen text, sound cues, offer, comment action, variants), hand it to production, then read the result against the account median and keep the lesson as a precedent. Learned from 60 posts read frame by frame (Wants and Needs + Robert McKeaveney, Dec 2026); works for reels, carousels, statics, stories, founder content and ads. Use when Dumitru or Alina say "trend jacking", "trendjacking", "pe ce trend sărim", "ce trenduri merg acum", "fă-l pe trendul ăsta", "jack la trendul", "cum băgăm brandul în trend", "un format viral pentru", "furăm formatul", "same format, our topic", "analizează contul X ca Wants and Needs", "ce a mers la ei", or send a viral post and ask how a brand could use it. First test brand: Hongry Royalty.'
---

# Trend jacking

Borrow attention that already exists. A trend is a shell the audience already knows how to read; we keep its
recognition marks and its itch, and put the brand into one of its slots. The cycle below is the same for every
brand, product and content type. The study it comes from is in `research/trend-jacking/` (60 posts, every frame,
every song, the comments) and in `references/mechanics.md`. The examples are clothing because the study was; the
moves transfer.

**Who wins.** The team's words in the chat, then `AGENTS.md`, the team rules and memory, the brand's own facts and
voice (its Vetto test file, its voice and visual books), then this skill. These are precedents, not rules: the team
decides and can veto at every gate.

## The five things to remember

1. **The bridge decides the result.** Put the product or offer *inside* the trend's mechanic: the prize, the winner,
   the fate, the answer, the victim, the thing found, or the reveal hidden in the trend's own motion. On Wants and
   Needs that was a median 2.3x the account's views; bolting the brand on after the round was 0.8x. Test: remove the
   brand; if the round loses its ending, the bridge is inside.
2. **Keep the recognition marks 1:1.** Text, layout, UI, sound, camera, props, hashtag. Change only the slot.
3. **The question is visible in frame 0, muted.** Then pay off fast, or re-hook every 2-5 s. Never 10 s of
   borrowed setup.
4. **The offer comes after the reveal** (last 2 s + caption), unless the offer IS the payoff.
5. **Design the comment** (one word, or pick a side), rotate the tell before the audience learns it, and plan
   the occasional post with no ad.

## The cycle

Work in one folder per run: `creative/trend-jacks/<YYYY-MM-DD>-<brand>/` (cards, briefs, read-outs). Templates in
`references/templates.md`.

### 0. Brief (5 minutes, no cost)
- Brand facts: product, offer ladder (what news we have now: drop, restock, early access, sale), prices, dates, who
  can be on camera, the tells the audience may already know, the team's vetoes. In Vetto: `vetto_insights` and
  `vetto_test_file` for the brand. A fact we do not have stays out and goes on the open-facts list.
- The job of this run: reach, follows, sale or comments, and the rung (`ad-ladder`: most jacks are R0-R1 attention
  with an R5 offer in the tail; the founder version is R2-R3 trust).
- Which accounts post it (brand account, founder/face account, persona account). Two layers work together: the brand
  jacks consumer trends; the face jacks creator formats and uses the brand's jacks as proof.

### 1. Find (free first; paid only after a yes)
Look for what already worked, not for what is new. A candidate needs proof: views well over that creator's own
median (aim 3x+), several rounds by different people, or a sound/format the comments name.
- **Free**: the built-in browser on Instagram Reels / TikTok search and the trend's hashtag (logged out gives few
  results; the TikTok helpers in `research/cultural-fluency/` and `research/vibe-merch/tools/fetch.mjs` already do
  this); TikTok Creative Center's public trend lists; Vetto Radar and the Meme Engine plan if they are running;
  comments asking "what's the song".
- **Paid, cheap**: study 1-3 accounts that jack well in a niche next to ours, or the creators of a trend, with
  `scripts/study.mjs` (treg, ~0.45 USD for two accounts x 30 posts with comments; run `--estimate` first, show it,
  wait for a yes, `vetto_spend_check` before and `vetto_cost` after).
- **Paid, Spyglass**: `getMedia` with `channel` INSTAGRAM or TIKTOK, a short creative `query`, `sortBy
  HIGHEST_OUTLIER`; credits, so ask first.
- **Own past winners** (theirs or ours): a jack that worked comes back after about a month with one or two
  components changed.
- **Cross a niche**: the best W&N reel jacked a phone-tech trend. Search one neighbouring niche that is bigger than
  ours, not only our own.
Write a **trend card** (template A) for each of 5-10 candidates. Look at the actual frames of the best round, not
only the caption.

### 2. Decode
For each card: the recognition marks, the itch, the second-by-second of the best round, the slots, the lifecycle
(rising, peak, saturated, evergreen) and the comment pattern. For a deep read of one post, run the study tools on it
and follow `references/post-analysis-brief.md` (beats, hook, song and picture, comments, why, transfer).

### 3. Fit test
Score each card with the fit test (template B): `python3 scripts/tj.py score <7 numbers>`. Go at 9+ of 14, never with
a 0 on rights or on brand fit and vetoes, and look again when the bridge is not a 2. To see how a bridge did before:
`python3 scripts/tj.py precedents --bridge inside` (or `--kind game`, `--kind sound`, ...).
Then load `antialgorithm`: write "the obvious jack here is X" and look for the slot only this brand can fill.

### 4. Write the jack
One jack brief per chosen trend (template C), in the brand's voice (`reverse-copy-identity` book if there is one):
- **Bridge** named from the table in `references/mechanics.md` §2, with the "remove the brand" sentence.
- **Beats to the second**: frame 0 question (readable muted) → escalation or first payoff by 3 s → re-hook every
  2-5 s → the reveal inside the trend's motion → 2 s product tail with the current offer → a loop back to the start
  if the format allows.
- **Text** verbatim, in the trend's own style (native app fonts for native trends).
- **Sound cue sheet**: the trend's sound if the trend is a sound (in-app licensed where possible); otherwise a bed;
  dip or silence before the reveal, drop on the first product frame; switch song at the reveal if it helps; beat-cut
  only the product tail. Must work muted.
- **Caption**: the trend's name and hashtag (so it sits in the trend's search) + one CTA line.
- **Comment action**: one word tied to the payoff ("comment CAR"), or a side to pick, or none on purpose.
- **3-5 variants**, each changing one component (hook text, bridge, sound, length, tell) for trial reels.
- **Rights**: we shoot the trend ourselves; no other creator's footage without permission; credit a borrowed
  creator format in the caption; no copyrighted master mixed in as "Original audio".
- The founder/face version of the same jack: the jack as proof inside a creator format ("we found this / we made
  this", a teardown, a quiz "which one sold more?").

### 5. Make
- Shot list for a phone shoot (most jacks need no crew), plus one reusable product tail shot once and used across
  jacks.
- AI production only after a cost estimate and a yes: `vetto-studio` (pictures, video from a reference),
  `character-swap` / `new-person-remake` (persona or new person in the trend's moves), `hypit` (edit), the Vetto
  Video Engine for the cut. Statics and carousels go through `brand-design-filter`.
- Check the cut against the brief: frame 0 muted, the reveal frame, the dip and drop, the end card, the safe zones.

### 6. The team decides, then post
- Show the cards that passed and the briefs: trend, bridge, frame-0 sketch, cost. Record each yes or veto in the
  team's own words (`vetto_decide`), and every reason for a no (it is the taste log).
- Post while the trend is rising or at its peak; evergreen formats any time. One tracked link per variant with the
  code in its name (`vetto_make_link`). Use trial reels for the variants where the platform has them; share the
  best one to everyone.

### 7. Read and learn
- After 48 h and 7 days (template D): views as a multiple of the account's median, like/view and comment/view vs
  median (`python3 scripts/tj.py read <baseline.json> views likes comments`; the baseline comes from
  `study.mjs` on the account), clicks and orders from the tracked link, comment themes (keyword answers,
  recognition, riffs, "spotted the tell", product questions, complaints).
- Verdict: winner → repost in about a month with one or two components changed; good bridge but weak trend → keep
  the bridge, swap the trend; weak → drop. Three weak posts in a row shrink the next post's first audience, so post
  fewer, stronger jacks.
- Write one line per post as a precedent (add it to the brand's precedents file or `vetto_save_stage`), and watch
  the fatigue signs: when the comments name the tell, rotate it.

## Split videos: their part 1, our part 2

A viral clip runs up to its transition, then our footage takes over (`research/hr-split/join.py`, finals in
`research/hr-split/final/`). Learned from Dumitru's notes on 2-3 Dec 2026:

1. **Part 1 must promise something.** Frame 0 shows that something is about to happen (a truck stacked with boxes, a
   phone over a drain, "accidentally caught this on camera", "wait for it"), so people stay to see the end.
2. **Read their logic before cutting.** Write the beats: setup, the build, the hit, and the cut they make themselves.
   Then keep their whole build and cut where their own video cuts (box off the bridge: topple → fall → bounce → land
   → hands open the lid → their cut to the product laid flat). Cutting the object mid-air and showing a different
   object somewhere else breaks the trick (v1 of that video was rejected: "tranziția și adaptarea e rea").
3. **The motion continues, one object, one direction.** What falls lands; what is thrown arrives; a tumbling phone
   keeps tumbling on our floor; the box that is opened holds our product. Match the direction, the camera height
   and the speed across the cut.
4. **The transition is the joke.** Our part subverts the promise (the robot charges the camera, the phone lands at
   the robot's feet, a face appears in the lens), with a short deadpan caption ("HR has been notified").
5. **Keep their sound from start to end** (`--audio original`): the suspense builds on it and the hit lands on the
   cut. Use our clip's own sound only when the joke needs it.
6. **A creator who talks and acts in part 1 is a person, not a prop.** If the viewer reads them as a creator (talks
   to camera, shows a phone), swap them for our persona with `character-swap` (Kling on the source), so the whole
   video is ours, with a cost estimate and a yes first.
7. Part 1 is someone else's footage: internal test only, or re-shoot it shot for shot before posting.

## Any content, not only reels

| Content | The shell | Slots that take a brand |
|---|---|---|
| Reel / TikTok trend | template, game, stunt, transition | prize, winner, fate, answer, victim, the find, the reveal in the motion |
| Sound trend | the song and its moment | what happens on the drop or the line |
| Meme template (static, carousel) | the picture and the line | the punchline, the number, the "what I actually bought" |
| UI parody (lock screen, DM, receipt, map, notification) | the interface | the message, the total, the sender |
| Game / quiz / illusion | the rules | the prize, the hidden thing, the right answer |
| Creator / education format | the structure (tier list, "10/10 but more niche", side-by-side, hook ladder) | the topic, the examples, the last rung (CTA as punchline) |
| Culture or news moment | the shared reference | our take, our product's part in it |
| Seasonal / calendar | the date everyone knows | the offer of that rung |
| Story / poll / comment-reply | the sticker or the reply format | the question, the options, the answer |
| Paid ad | any of the above | the same; the offer end card follows the platform's ad rules |

## First test: Hongry Royalty

The merch shop fake-door test. Before it starts, the open facts: handles and who can be on camera, the Drop 01 items
and prices, the offer ladder, the team's vetoes (see memory: vibe research of 1 Dec 2026, ad-ladder batch 01). Ideas
the study suggests (proposals for the team, not decided):
- Winner by elimination: spin the bottle among four tee types (logo tee, fast-fashion, band tee, Hongry Royalty);
  the losers meet a comic end; ours remains.
- Offer is the prize: an "only 1% can pause" or "find the crown" game whose one hidden frame holds the drop's code
  word; caption "comment if you got it".
- Product is the fate: "Order food / Cook at home" wheel always lands on the delivery, and the rider wears the merch.
- UI parody carousel: the lock-screen notification where the "crime" total equals the drop's price.
- Cross a niche: a food or delivery trend (the restaurant paper as a trophy) with the merch as the find.

## Files
- `references/mechanics.md`: what was learned, with evidence per post (bridges, timing, offer, sound, comments,
  fatigue, volume, statics, risks).
- `references/templates.md`: trend card, fit test, jack brief, read-out.
- `references/post-analysis-brief.md`: how to read one post frame by frame.
- `references/precedents-wn-robert-2026-12.json`: the 60 analysed posts (numbers, trend, hook, bridge, formula,
  transfer ideas, folder with frames).
- `scripts/study.mjs` + `scripts/sc.mjs`: collect the last N posts of any Instagram accounts with comments, through
  treg, cached and capped (`--estimate` first).
- `scripts/process.py`: frames (hook at 4 fps, body at 1 fps, every cut), contact sheets with timestamps,
  loudness per second, Whisper transcript, Shazam song ID. Free, local.
- `scripts/tj.py`: fit-test score, precedent search, read-out against the baseline.
