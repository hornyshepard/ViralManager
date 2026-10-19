# Tests that settle the contested notes

Where sources disagree, or where one creator claims something nobody checked, we do not pick a winner by opinion. Each row is a small experiment. Results go on a test card ([templates/15-test-card.md](templates/15-test-card.md)) and change the note's status. **No paid test runs without the team's yes and an estimate.**

Prices used (our route, approximate): Nano Banana Pro image 0.15 USD; Seedance 2.0 Mini 0.09 USD a second at 720p, 4 s minimum billed (4 s = 0.36, 6 s = 0.54, 8 s = 0.72). Drafts at 480p cost about half (not yet confirmed on our account).

Method for every row: same character, same still, same seed where possible; change one thing; three samples when it is a still, a second look by another person when it is a clip; record what the team said.

| # | Question | Change | Notes it feeds | Cost |
|---|---|---|---|---|
| 01 | Does a closing sentence stop the last frames reverting? | 6 s talking clip with and without "ends holding a final pose, no talking" | closing-frame, failure-end-revert | 1.08 |
| 02 | Does an "avoid" line help or hurt on stills? | Same still with and without "no shiny plastic skin, no harsh sharpening, no oversaturated colour"; 3 each | negatives-on-stills | 0.90 |
| 03 | First frame or references only? | Same 6 s shot from a first frame, and from references with a plate; compare plasticity and position drift | first-frame-vs-refs, keyframes-then-animate | 1.35 |
| 04 | Do printed timestamps on a storyboard sheet get drawn into the video? | Two eight-panel sheets, with and without timestamps; one 8 s video each | storyboard-sheet | 1.90 |
| 05 | Film look or clean digital cinema? | Same 4 s shot with recipe A, recipe B, and a native phone look | cinematic-look-two-recipes, look-mode | 1.08 |
| 06 | Does a short prompt beat a long one on one shot? | 40 words vs 250 words, same still | prompt-size-by-job | 0.72 |
| 07 | Is a defect list better than "phone front camera" alone? | 4 s with and without shake, focus hunting, exposure breathing | native-handheld-defects | 0.72 |
| 08 | Does Seedance 2.0 Mini speak a quoted line with matching lips, and how long may it be? | 4 s clips: 6 words, 8 words, 14 words in about 3 s | line-length-math, lip-sync-from-audio, P02 | 1.08 |
| 09 | Does "relight the person" fix a pasted-in look? | Sheet + plate scene still with and without the line; 3 each | relight-the-subject | 0.90 |
| 10 | One face on a sheet or several? Our own persona sheet shows six expressions. | Two sheets (one face, six faces); three 4 s clips each; count identity slips | one-face-per-sheet, failure-identity-drift | 2.56 |
| 11 | Does extra duration slow rushed speech? | A line in 6 s and the same in 8 s | duration-headroom | 1.26 |
| 12 | Can our image model set a short headline and a wordmark? | One headline, one wordmark, 3 each | text-in-images, prop-lock | 0.90 |
| 13 | Kelvin values or clock-direction words for light? | Same portrait, two phrasings, 3 each | lighting-library | 0.90 |
| 14 | Is an opening wide worth its first 1.5 s? | 6 s clip with and without the wide | establishing-wide-first | 1.08 |
| 15 | Does a product label stay legible at medium close-up? | Package at chest height, label to camera, 4 s; and a macro | brand-visibility-in-frame | 0.72 |
| 16 | Warm-up, one niche and one post a day: does it show in reach? | Four accounts, two with warm-up and one niche, two without; no generation cost | warm-up-and-cadence, one-niche, account-setup | 0 |

**Order if money is tight:** 08 (it decides how we make talking heads), 10, 03, 01, 09.

**Reading results.** One clip is not evidence. Compare matched runs, and say what the team preferred and why. A result becomes a precedent only when it is written on a card.

## Second batch (15 Oct 2026, from sources S14 to S20)

Eight more experiments, from the writing, UGC and PS2 sessions. They are listed apart on purpose: the engine reads only the first table above (its Brand brain shows 16 tests, and its test counts them). To bring these in, move the rows up into the first table and change the counts in `engine/test/method-tests.test.js`; that is for the team and vetto-ops to decide. The same rules apply: no paid test runs without the team's yes and an estimate.

| # | Question | Change | Notes it feeds | Cost |
|---|---|---|---|---|
| 17 | Does a flat, deadpan performance line fall flat, and does a line from the persona's own personality beat it? | Same still, same 6 s line, three performance lines ("dry, deadpan, flat"; "low-key confident, casually impressed, natural rhythm"; one from the persona's personality) | deadpan-lives-in-the-words, performance-line-from-personality | 1.62 |
| 18 | Is "feed me plz thanks" said right, and which spelling works? | Four 4 s clips, the line spelled four ways ("feed me plz thanks", "feed me please thanks", with commas, with "p l z") | failure-mispronounced-name, dialogue-belongs-to-the-writer | 1.44 |
| 19 | Does one master sheet of framing panels keep a persona steadier across cuts than three separate stills? | One four-panel sheet against three stills as references; the same 8 s two-cut clip each; count identity slips and position drift | master-image-sheet, references-are-truth-not-start-frames, first-frame-vs-refs | 2.04 |
| 20 | Which gets Fred's look: the engine vocabulary of the PS2 pack or our own airbrush style analysis? | Same persona, same pose, two prompts; 3 each | engine-era-render-language, texture-ceiling | 0.90 |
| 21 | One anchored gesture per cut, or a gesture on many words? | 8 s two-cut clip: one general prop line plus one anchored gesture per cut, against a gesture on many words | gesture-anchored-to-words, failure-prop-overacting | 1.44 |
| 22 | Do our UGC scripts still work when the AI person states only facts? | Rewrite ten scripts so the person states facts and never an experience; Alina and Dumitru rate before and after; no generation cost | avatar-states-facts-not-experience | 0 |
| 23 | How many of six scripts survive a one-hour script session? | One session with T22; count the scripts the team keeps; post three as organic tests; no generation cost | co-write-with-the-crowd, layered-writing-loop, laugh-test-yourself | 0 |
| 24 | Do captions inside the middle square get read on the profile grid? | The same video with captions inside the square and outside; compare on the grid; no generation cost | caption-safe-square | 0 |

**Order for the second batch:** the free ones first (22, 23, 24), then 17 (it decides how we word performances), 18, 21, 19, 20.
