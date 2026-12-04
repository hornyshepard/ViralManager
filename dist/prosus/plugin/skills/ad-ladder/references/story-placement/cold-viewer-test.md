# The cold viewer test

The video is for people who have never heard of the brand. So the last judge before the team is someone who has
never heard of it either. Free, about a minute, done by a fresh agent that gets nothing but what a viewer gets.

Why it exists: on 2 Dec 2026 the the tarot app drawer episode was shown to a group of colleagues. "What is this? I'm so
confused." "It's just very fragmented." They did not see it was a post for an app until it was explained.

## When
1. **On the brief**, before any money: the fresh agent reads only what a viewer would see and hear, in order (the
   beats table's picture, on-screen text and lines, second by second; no logline, no bridge, no brand notes).
2. **On the cut**, before it goes to the team: the fresh agent sees one frame a second and the transcript.

## How (on a cut)
    bash scripts/cold_pack.sh VIDEO.mp4 OUT_DIR      # sheets of 12 frames (1 a second) + audio.txt

Then start a fresh agent (no shared context, a cheaper model is fine) with only this:

> You are an ordinary person scrolling TikTok on your phone. A short vertical video (about N seconds) plays once.
> You have never heard of the people or any brand in it. Judge only what is in front of you. [the sheets, in order,
> 12 seconds each, left to right, top row then bottom row; the transcript file]. Do not open any other file or page.
> Answer briefly and honestly, like a real viewer, not a critic being kind:
> 1. In ONE sentence: what did you just watch?
> 2. Is it an ad or a promotion? If yes: for what (product, app, brand), and what does that thing do, in your own
>    words? If you cannot tell, say so.
> 3. At which second did you first understand what the video is about, if ever?
> 4. What confused you? (list, short)
> 5. Would you comment? If yes, what would you write?
> 6. Score 1-5: how easy was it to follow on first watch?

The agent never sees the brief, the brand's name in the prompt, or our intention. One agent per video; for an
important cut, two agents and take the worse answer.

## Pass
- Its one sentence names **the situation** and **the product's kind and what it does** (not only the brand name).
- It understood **within the first 5 s** (answer 3), and the product's role by 30 % of the length.
- Its confusions are small (a word, a number), not "what is this".
- Score 4 or 5.

Anything less is a fail: fix the brief or the cut and test again with a new fresh agent (never the same one, it has
seen it). Write the answer verbatim in the brief (template C, "Cold viewer test") and check #13.

Note: the frames are shown small, so text under about 50 px on a 1080 x 1920 frame may read as "hard to read" in the
test; on a phone it is small too, so treat that as a real fail.

## What the first tests found (2 Dec 2026), so briefs avoid it
| Video | Understood at | Score | What confused the stranger |
|---|---|---|---|
| the tarot app "Nobody Touches the Drawer" (37 s) | 22-24 s | 3/5 | no product for 20 s; "Day 3/6/9" and short lines hard to connect; "Death?" read as a real death; "Comment ONE" with no reason |
| the tarot app "47 messages" (18.5 s) | ~10 s | 3/5 | the two half labels unexplained at first; small counter and poll text; "23:47" with no reason; "TOP or BOTTOM?" unclear; brand name only tiny at the end; nothing says it is an ad until the card |

Fixes that follow: say in frame 0 what the video is about (a one-line title over the hook, e.g. "Same message. Two
ways to deal with it."); show the brand's name the moment the product appears, not only at the end; every label,
number and hour explains itself ("TOP: asks everyone", "same night, 23:47"); the comment ask says why ("Which one
are you? TOP or BOTTOM"); no word that means something darker than you intend at the product moment.
