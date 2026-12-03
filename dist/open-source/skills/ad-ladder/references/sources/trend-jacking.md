# Idea source: a trend (trend jacking)

Part of `ad-ladder`. The idea that comes out of it takes a rung and a code like every other idea:
`R0 · TJ · <bridge> · F.. · K0` (TJ = trend jack, the bridge from `references/trend-jacking/mechanics.md` §2).

Borrow attention that already exists. A trend is a shell the audience already knows how to read; we keep its
recognition marks and its itch, and put the brand into one of its slots. The cycle below is the same for every
brand, product and content type. It comes from a frame-by-frame study of 60 posts by two accounts that jack trends
well (a clothing brand and its founder); the lessons are in `references/trend-jacking/mechanics.md`. The examples are
clothing because the study was; the moves transfer.

**Who wins.** The person's words in the chat and their standing rules, the brand's own facts and voice, then this
skill. These are precedents, not rules: the person decides and can veto at every gate.

## The five things to remember

1. **The bridge decides the result.** Put the product or offer *inside* the trend's mechanic: the prize, the winner,
   the fate, the answer, the victim, the thing found, or the reveal hidden in the trend's own motion. In the study,
   jacks with the brand inside the mechanic got about three times the views of jacks where the brand was bolted on
   after the round. Test: remove the brand; if the round loses its ending, the bridge is inside.
2. **Keep the recognition marks 1:1.** Text, layout, UI, sound, camera, props, hashtag. Change only the slot.
3. **The question is visible in frame 0, muted.** Then pay off fast, or re-hook every 2-5 s. Never 10 s of
   borrowed setup.
4. **The offer comes after the reveal** (last 2 s + caption), unless the offer IS the payoff.
5. **Design the comment** (one word, or pick a side), rotate the tell before the audience learns it, and plan
   the occasional post with no ad.

## The cycle

Work in one local folder per run: `ideas/<YYYY-MM-DD>-<brand>/` (cards, briefs, read-outs). Templates in
`references/trend-jacking/templates.md`.

### 0. Brief (5 minutes, no cost)
- Brand facts: product, offer ladder (what news we have now: drop, restock, early access, sale), prices, dates, who
  can be on camera, the tells the audience may already know, the person's vetoes. A fact we do not have stays out and
  goes on the open-facts list.
- The job of this run: reach, follows, sale or comments, and the rung (most jacks are R0-R1 attention with an R5 offer
  in the tail; the founder version is R2-R3 trust).
- Which accounts post it (brand account, founder/face account, persona account). Two layers work together: the brand
  jacks consumer trends; the face jacks creator formats and uses the brand's jacks as proof.

### 1. Find (free)
Look for what already worked, not for what is new. A candidate needs proof: views well over that creator's own
median (aim 3x+), several rounds by different people, or a sound/format the comments name.
- Browse the platforms' own search and the trend's hashtag in a browser, the platforms' public trend lists (for
  example TikTok Creative Center), and comments asking "what's the song".
- **Own past winners**: a jack that worked comes back after about a month with one or two components changed.
- **Cross a niche**: the best jack in the study borrowed a phone-tech trend for a clothing brand. Search one
  neighbouring niche that is bigger than yours, not only your own.
- Look and take notes; do not download or repost other people's videos.
Write a **trend card** (template A) for each of 5-10 candidates. Look at the actual frames of the best round, not
only the caption.

### 2. Decode
For each card: the recognition marks, the itch, the second-by-second of the best round, the slots, the lifecycle
(rising, peak, saturated, evergreen) and the comment pattern. For a deep read of one post, follow
`references/trend-jacking/post-analysis-brief.md` (beats, hook, song and picture, comments, why, transfer). If you
have the video file (your own post, or one you have the rights to study), `scripts/trend-jacking/process.py` makes
the frames, cut times, loudness and transcript for it.

### 3. Fit test
Score each card with the fit test (template B): `python3 scripts/trend-jacking/tj.py score <7 numbers>`. Go at 9+ of
14, never with a 0 on rights or on brand fit and vetoes, and look again when the bridge is not a 2. If you keep your
own precedents file (one JSON object per analysed post), `tj.py precedents --file <it> --bridge inside` searches it.
Then, if the `antialgorithm` skill is installed, load it: write "the obvious jack here is X" and look for the slot only
this brand can fill.

### 4. Write the jack
One jack brief per chosen trend (template C), in the brand's voice (its voice book if there is one):
- **Bridge** named from the table in `references/trend-jacking/mechanics.md` §2, with the "remove the brand" sentence.
- **Beats to the second**: frame 0 question (readable muted) → escalation or first payoff by 3 s → re-hook every
  2-5 s → the reveal inside the trend's motion → 2 s product tail with the current offer → a loop back to the start
  if the format allows.
- **Text** verbatim, in the trend's own style (native app fonts for native trends).
- **Sound cue sheet**: the trend's sound if the trend is a sound (in-app licensed where possible); otherwise a bed;
  dip or silence before the reveal, drop on the first product frame; switch song at the reveal if it helps; beat-cut
  only the product tail. Must work muted.
- **Caption**: the trend's name and hashtag (so it sits in the trend's search) + one CTA line.
- **Comment action**: one word tied to the payoff ("comment CAR"), or a side to pick, or none on purpose.
- **3-5 variants**, each changing one component (hook text, bridge, sound, length, tell) for trial posts.
- **Rights**: shoot the trend yourself; no other creator's footage without permission; credit a borrowed creator
  format in the caption; no copyrighted master mixed in as "Original audio".
- The founder/face version of the same jack: the jack as proof inside a creator format ("we found this / we made
  this", a teardown, a quiz "which one sold more?").

### 5. Make
- Shot list for a phone shoot (most jacks need no crew), plus one reusable product tail shot once and used across
  jacks.
- AI production only after a cost estimate and a yes. Never put a real person's face or body into a video without
  their consent.
- Check the cut against the brief: frame 0 muted, the reveal frame, the dip and drop, the end card, the safe zones.

### 6. The person decides, then post
- Show the cards that passed and the briefs: trend, bridge, frame-0 sketch, cost. Write down each yes or veto in the
  person's own words, and every reason for a no (it becomes a taste log).
- Post while the trend is rising or at its peak; evergreen formats any time. One tracked link per variant with the
  code in its name. Use trial posts for the variants where the platform has them; share the best one to everyone.

### 7. Read and learn
- After 48 h and 7 days (template D): views as a multiple of the account's median, like/view and comment/view vs
  median (`python3 scripts/trend-jacking/tj.py read <baseline.json> views likes comments`; the baseline is the
  account's own last 30 posts), clicks and orders from the tracked link, comment themes (keyword answers,
  recognition, riffs, "spotted the tell", product questions, complaints).
- Verdict: winner → repost in about a month with one or two components changed; good bridge but weak trend → keep
  the bridge, swap the trend; weak → drop. Three weak posts in a row shrink the next post's first audience, so post
  fewer, stronger jacks.
- Write one line per post as a precedent in a local file, and watch the fatigue signs: when the comments name the
  tell, rotate it.

## Split videos: part 1 sets it up, part 2 pays it off

A clip runs up to its transition, then the brand's footage takes over. What works:

1. **Part 1 must promise something.** Frame 0 shows that something is about to happen (a truck stacked with boxes, a
   phone over a drain, "accidentally caught this on camera", "wait for it"), so people stay to see the end.
2. **Read the logic before cutting.** Write the beats: setup, the build, the hit, and the cut the clip makes itself.
   Then keep the whole build and cut where the clip's own cut is (box off the bridge: topple → fall → bounce → land
   → hands open the lid → the cut to the product laid flat). Cutting the object mid-air and showing a different
   object somewhere else breaks the trick.
3. **The motion continues, one object, one direction.** What falls lands; what is thrown arrives; a tumbling phone
   keeps tumbling on the new floor; the box that is opened holds the product. Match the direction, the camera height
   and the speed across the cut.
4. **The transition is the joke.** Part 2 subverts the promise with a short deadpan caption.
5. **Keep part 1's sound from start to end**: the suspense builds on it and the hit lands on the cut.
6. **Part 1 is footage you own.** Shoot it yourself, shot for shot, or license it. Never splice someone else's
   video into a post.

## Any content, not only reels

| Content | The shell | Slots that take a brand |
|---|---|---|
| Reel / short video trend | template, game, stunt, transition | prize, winner, fate, answer, victim, the find, the reveal in the motion |
| Sound trend | the song and its moment | what happens on the drop or the line |
| Meme template (static, carousel) | the picture and the line | the punchline, the number, the "what I actually bought" |
| UI parody (lock screen, DM, receipt, map, notification) | the interface | the message, the total, the sender |
| Game / quiz / illusion | the rules | the prize, the hidden thing, the right answer |
| Creator / education format | the structure (tier list, "10/10 but more niche", side-by-side, hook ladder) | the topic, the examples, the last rung (CTA as punchline) |
| Culture or news moment | the shared reference | our take, our product's part in it |
| Seasonal / calendar | the date everyone knows | the offer of that rung |
| Story / poll / comment-reply | the sticker or the reply format | the question, the options, the answer |
| Paid ad | any of the above | the same; the offer end card follows the platform's ad rules |

## Worked example: Fry Court (invented)

A merch shop with a fake-door test (a limited drop of shirts; "Buy" opens a waiting list). Before it starts, the open
facts: handles and who can be on camera, the drop's items and prices, the offer ladder, the vetoes. Ideas the method
suggests (proposals, not decisions):
- Winner by elimination: spin the bottle among four tee types (logo tee, fast-fashion, band tee, Fry Court); the
  losers meet a comic end; ours remains.
- Offer is the prize: an "only 1% can pause" or "find the crown" game whose one hidden frame holds the drop's code
  word; caption "comment if you got it".
- Product is the fate: an "Order food / Cook at home" wheel always lands on the delivery, and the rider wears the merch.
- UI parody carousel: the lock-screen notification where the "crime" total equals the drop's price.
- Cross a niche: a food or delivery trend (the restaurant receipt as a trophy) with the merch as the find.

## Files
- `references/trend-jacking/mechanics.md`: what was learned (bridges, timing, offer, sound, comments, fatigue,
  volume, statics, risks).
- `references/trend-jacking/templates.md`: trend card, fit test, jack brief, read-out.
- `references/trend-jacking/post-analysis-brief.md`: how to read one post frame by frame.
- `scripts/trend-jacking/process.py`: for video files you have: frames (hook at 4 fps, body at 1 fps, every cut),
  contact sheets with timestamps, loudness per second, Whisper transcript, Shazam song ID. Free, local.
- `scripts/trend-jacking/tj.py`: fit-test score, search of your own precedents file, read-out against the baseline.
