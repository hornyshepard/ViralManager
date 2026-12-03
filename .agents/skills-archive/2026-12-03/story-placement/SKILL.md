---
name: story-placement
description: 'Write the narrative brief for a short video where a product or service lives inside a story (as the gift, weapon, key, prize or cure) and the audience takes part (comment a word to unlock the next episode, vote the next move, spot the hidden brand). Any brand, language and visual style; the style is chosen after the story. Gives cast and world, one of 10 story engines, the bridge, beats to the second, brand seeds, claims in the character''s voice with proof, the interaction, and a series bible. Use whenever Dumitru or Alina say "plasare de produs", "product placement", "un scenariu pentru", "brief narativ", "o poveste cu produsul", "un serial pentru brand", "mini-serial", "telenovelă cu produsul", "episodul următor", "cum băgăm produsul în poveste", "scenarii de plasare", "branded story", "branded series", "skit with the product", or send a story video with a product inside and ask how it is built or how to do the same for a brand.'
---

# Story placement

A placement works when the story would lose its ending without the product. The audience comes for the
characters, stays for the escalation, and meets the product at the top of it, as one more move of the plot, with
the same weight as the biggest thing that happened before. Then they are asked to do one small thing that changes
what happens next.

This skill writes the **brief**: everything a production team (a phone shoot, an AI studio, an animator) needs to
make the video without asking what it is about. It does not fix the language or the look; those come from the
brand and the audience.

It was born from one reference read frame by frame (Revyline toothpaste inside a 60 s animated soap opera, 402.9K
views, 2 Dec 2026: `research/product-placement/ref-01/DECUPAJ.md`, as a filled brief in
`references/example-revyline.md`). Add every new reference you decode to `research/product-placement/` and its
lesson to `references/precedents.md`.

**Who wins.** The team's words in the chat, then `AGENTS.md`, the team rules and memory, the brand's own facts and
voice (its Vetto test file, `reverse-copy-identity` book, `reverse-visual-identity` book), then this skill. These
are precedents, not rules: the team decides and can veto at every gate.

## The rule above the rest: a stranger gets it

Show the video to someone who knows nothing about the brand. If they cannot say in one sentence what they saw and
what it is for (which product, what it does), the video is not ready, however good the story. Learned the hard way
(2 Dec 2026): the Nine of Cups drawer episode was shown to the Toqan team, who said "What is this? I'm so confused",
"it's just very fragmented"; the product came at 60 %, the story jumped between days, the short lines sounded like
comments and nobody knew who was speaking. Run the cold viewer test (step 9) on every brief and every cut.

For a **cold audience** (an ad, a new account, the first episode of anything) this means:
- **0-3 s: one simple situation everyone recognises, and what it is about**, readable muted.
- **The product, or its idea, comes in by 30 % of the length**, as the answer to that situation. The late entrance
  (60 %, the Revyline shape) only works for a serial whose audience already knows the characters.
- **One continuous story**: at most one jump in time, and it is shown plainly (a clock, "that night").
- **It is always clear who speaks**: the speaker is on screen, or named; no stream of short lines that read like
  comments.
- **No wordplay to decode** at the moment that carries the product.

## The seven things to remember

1. **Remove the product: the episode must lose its ending.** If the story still works without it, the product is
   glued on. Fix the bridge, not the dialogue.
2. **The bridge is something the story and the product share**: an attribute (taste, colour, season, speed,
   sound), a function (the story needs exactly what the product does), or the stakes (the product is what they
   fight for). Revyline: she wants summer → a truck of watermelons in the snow → toothpaste that tastes of watermelon.
3. **The pain is small, true and said by a character**, as a line of dialogue, not a market problem.
   "My teeth hurt when I drink something hot", not "sensitivity affects 1 in 3 adults".
4. **The product enters with the weight of the biggest beat.** Same music, same reverence, same camera as the
   car or the wedding. The contrast is the joke and the placement at once.
5. **Claims come from the character, and each one has a proof on screen.** Translate the confirmed claim into
   that character's words (the wrong mouth is funnier and remembered longer); show the test (hot tea, "it doesn't
   hurt"). A claim without a proof shot stays out.
6. **Seed the brand in the world before it appears**: 2-4 small sightings (a shop sign, a jar on a shelf, the
   product's attribute, a word, a sound). When the product comes, it already belongs. The seeds can become a game.
   A seed does not have to be the logo: the logo, brand colours or mascot only where the team's rules allow them.
7. **One interaction, one word, and it must change something.** "Comment WATERMELON for episode 4": the answer
   unlocks the next episode, and the promise is kept. When the product has a vivid word (a flavour, a name), make
   it the comment word; when its word is bland, take the word from the story's turn instead. Never ask for what
   you will not act on.

## The anatomy (the 12 parts every brief fills)

| # | Part | Question it answers |
|---|---|---|
| 1 | World | Where are we, in a picture the audience recognises in one second? |
| 2 | Cast | 2-4 speaking archetypes from the audience's own culture, each with one trait pushed far and one signature line (extras without lines are free) |
| 3 | Engine | Which story machine repeats (gift ladder, rival duel, fixer…): `references/engines.md` |
| 4 | Hook | Which conflict is visible in the first 3 s, muted? |
| 5 | Escalation | Which 1-3 beats rise, each paying off in 3-8 s? |
| 6 | Pain line | Which small true problem does a character say out loud? |
| 7 | Bridge | What do the top of the story and the product share? (`references/engines.md` §Bridges) |
| 8 | Entrance | As what does the product arrive: gift, weapon, key, prize, cure, secret, peace offering, evidence? |
| 9 | Claim in voice + proof | Which 1-2 confirmed claims, in whose words, proven by which shot? |
| 10 | Seeds | Where is the brand hidden 2-4 times before the entrance? |
| 11 | Interaction | Which one word or choice, what it unlocks, how the answer is used (`references/interaction.md`) |
| 12 | Series hook | What stays open for the next episode; where to get it: buy, download or join the waitlist (in-world line + caption) |

## Timing (percent of the length; `python3 scripts/sp.py beats 30` prints it in seconds)

**Cold audience (the default): `sp.py beats 30`**

| Share | Role |
|---|---|
| 0-10 % (at least 0-3 s) | The situation everyone recognises + what it is about, readable muted |
| 10-30 % | The product or its idea enters as the answer (by 30 % at the latest) |
| 30-70 % | The story goes on with the product in it: it works, we see the proof, things escalate |
| 70-85 % | The payoff (the contrast, the twist, the life after) |
| 85-100 % | The message in one plain line + the interaction + where to get it |

**Serial with a known audience only: `sp.py beats 30 --serial`** (the Revyline shape)

| Share | Role |
|---|---|
| 0-5 % (at least 0-3 s) | Hook: the conflict, readable muted |
| to 50 % | Escalation: 1 beat (under 25 s), 2 beats (25-49 s), 3 beats (50 s and more); a payoff or a new turn every 3-8 s |
| 50-60 % | Pain line, said by a character, then the biggest absurd move |
| 60-68 % | Product entrance, with the weight of the biggest beat |
| 68-85 % | Claim in voice + proof on screen |
| 85-92 % | Callback gag (a line or image from earlier comes back) |
| 92-100 % | Interaction line in character + where to buy |

Revyline at 60 s: hook 0-3, three beats to 29, pain at 32, watermelons at 36, product at 38, proof to 51, callback
52, CTA 54-60. Product time: 16 s of 60, after 37 s of pure story.

Under 50 s the pain line and the absurd move share few seconds. Two ways out: the pain line becomes the last beat
of the escalation, or (for a service or an app, where the product in action IS the big move) drop the separate
absurd move and give its seconds to the entrance and the proof.

## The procedure

Work in one folder per run: `creative/story-placements/<YYYY-MM-DD>-<brand>/`. Templates in
`references/templates.md`.

### 0. Facts (free, 5 minutes)
- The brand, the product or service, the current offer (only real ones), where it is got (link, code, app
  store, SKU, waitlist), confirmed claims only, the team's vetoes and house rules, the market and region,
  language(s), platform, length, the account that posts it. In Vetto: `vetto_insights` and `vetto_test_file` for
  the brand; if the brand is not in Vetto, take the facts from the team's memory and files and ask for the rest.
  A fact we do not have goes on the open-facts list, never into a line.
- The job: reach, follows, comments, sign-ups, sale. The rung from `ad-ladder`: a story placement usually sits at
  R1-R3 (a character has the problem, the product solves it on screen). Take only the rung from ad-ladder; its
  idea, format and video codes are built for other formats. Code the episode `R2 · SP · <engine>`. Ad-ladder's
  rule holds: an offer appears only if it is real, and only in the tail and the caption.
- **Not out yet** (waitlist, pre-launch): never show it as something you can buy today. Make the character an
  early tester, the product a secret prototype, or set the story openly after launch; the ask is the waitlist.

### 1. Product truths card (template A)
List, before any story: 3-6 **pain moments** (small, specific, sayable in one line, in a place and a time), 3-6
**attributes you can see or hear** (taste, colour, shape, sound, speed, size, the moment of use), 1-3 **proofs you
can film** (a before/after, a test, a reaction), and the **confirmed claims** with their source. A service or an
app is no different: the pain is a moment ("the meeting room is double-booked again, and the client is in the
lift"), the attribute is what it looks like on a phone or in the hand, the proof is the screen or the result.
Pick 1 pain + 1 attribute + 1 proof per episode; the rest feeds the next episodes.
- A claim that needs time ("learns your taste", "lasts a year") is proven across the series (planted in one
  episode, paid off in a later one) or with an honest time card ("three weeks later"). If neither fits, it stays out.
- What the product itself shows (a recipe, a reading, a screen, a label) can be quoted as the product's content;
  a claim is a promise about the effect, and only those need the brand's confirmation.

### 2. World and cast card (template B)
- Archetypes the **target audience** knows in one second in **their** culture (the Revyline cast is Russian 90s:
  bandit with a heart of gold, princess, snobbish shop assistant, strict teacher mother; a Dutch audience has
  other ones). Take them from `audience-avatars` cards, from the comments of the account, from `trend-jacking`
  formats, or from the team. Mark each archetype **verified** (cards, comments, a native speaker's or the team's
  yes) or **hypothesis**; a cast of hypotheses scores at most 1 on check #3 until someone from that culture says
  yes. Each character: one trait pushed far, a look in three words, a signature line, what they want.
- The world: a place and a season with a built-in contrast (luxury shop vs Soviet block, snow vs watermelons).
- Actors and invented characters, yes; no real public figure, no private person without consent, no AI
  character made to look like a real person; no group mocked for who they are (the joke is the trait, not the
  identity).

### 3. Engine (load `antialgorithm` here)
Pick from `references/engines.md` the engine where the product has a natural slot. Write "the obvious version is
…" and then the version only this brand can make. Write 2-3 premises in one line each, give each an estimated
check total (template E), keep the highest unless the team says otherwise. Antialgorithm works on the premise, the
situation, the bridge and the twist; the cast stays familiar on purpose (recognition in one second is the point).

### 4. Bridge and entrance
Name the bridge type and write the two sentences that prove it:
- "The top of the story and the product share ___."
- "Without the product, the episode ends with ___ and loses its payoff."
Then the entrance (gift, weapon, key…) and the line that brings it in, in character.

### 5. Beats to the second (template C)
Use the timing table. For every beat: picture, line (verbatim, in the episode's language, with a translation if
the team reads another), on-screen text, sound, role. Rules:
- The first frame shows the conflict muted; subtitles for every line (most people watch muted).
- A payoff or a new turn every 3-8 s; no setup longer than 8 s with nothing new.
- The pain line before the product, the product at the top, the proof right after.
- The claim lines are the character's own words; write the brand's original claim next to them, to check.
- The callback closes a loop the viewer saw earlier.
- The last line asks for the interaction in character, then says where to get it.

### 6. Seeds
2-4 sightings before the entrance, of at least two kinds (a sign, an object, a word in a line, a sound, the
product's attribute foreshadowed), each on screen for under a second and never as a cutaway. Without a logo a seed
still reads as the brand when it is the product's own attribute or shape (the watermelon before the watermelon
toothpaste), its name said in passing, or its sound. Logo, brand colours, mascot: only where the team's rules allow
(in Vetto: no logo or BLOB without a yes). Note the timecodes; they can become the "spot the brand" game.

### 7. Interaction (`references/interaction.md`)
One main interaction per episode. Write: the exact ask (in character), the word or the options, the threshold or
the time limit, what each answer changes, and what the team does within 48 h. Keep the promise: if "comment X for
episode 4" gets the comments, episode 4 exists, and the top comment can become a line in it.

### 8. Series bible (template D, for a serial)
Cast sheets, running gags, signature lines, the episode-to-product map (each episode one pain, one attribute,
one proof; a different product or feature when the brand has several), the interaction ritual, the cliffhanger
pattern, and the tells to rotate before the audience is tired of them.

### 9. Check (template E; `python3 scripts/sp.py score <13 numbers>`) and the cold viewer test
Thirteen checks scored 0-2. Go at 19+ of 26, and never with a 0 on #11 (claims and rights), #12 (vetoes and house
rules) or #13 (cold viewer). Unknown vetoes score 1 and go on the open-facts list.
**The cold viewer test** (`references/cold-viewer-test.md`), twice: on the brief before any money is spent (a fresh
agent reads only the beats table as a viewer would see and hear it), and on the cut before it goes to the team (a
fresh agent sees the frames and hears the transcript, nothing else). It must say in one sentence what it saw and
what it is for, name the product's kind and what it does, and get it within the first 5 s. If not: fix the brief or
the cut, not the test.

### 10. Style options and hand-off
The brief is style-free. At the end, propose 2-3 ways to make it (live action on a phone, UGC POV, AI 3D
caricature, 2D, puppets, stop motion, a carousel with speech bubbles) with what each needs: how many characters
must stay the same across shots, which shots must show the label readably, which proof shot is filmed for real.
- AI production only after a cost estimate and a yes: `vetto-studio` (characters, scenes), `hypit` (video), the
  Vetto Video Engine for the cut; `vetto_spend_check` before, `vetto_cost` after.
- Live action: a shot list; the proof shot is always real.
- The team's one-person-per-video rule is for UGC-style ads with real people; a story with a cast is a different
  format. Ask the team the first time a cast story goes out on an account.

### 11. The team decides, post, read
- Show the premises, the chosen brief and the check. Record each yes or veto in the team's own words
  (`vetto_decide`) with the reason for every no.
- Post with a tracked link per episode (`vetto_make_link`), the disclosure the platform and the law ask for when the
  brand pays a creator (paid partnership label, #ad), and the interaction line also in the caption.
- After 48 h and 7 days: views vs the account median, completion if the platform shows it, comments per 1,000
  views, how many comments are the interaction word, link clicks. Read the comments: did they name the product?
  The attribute? Did they ask where to buy? One line per episode into `references/precedents.md`.

## Any length, any format

| Format | What changes |
|---|---|
| 15 s | One beat of escalation; the hook is the pain or the absurd move; seeds 1-2; interaction = vote |
| 30-45 s | Cold: product by 9 s at 30, by 13 s at 45. Serial: two beats, product at ~60 %; merge the pain line into the last beat |
| 50-60 s | Three beats; full anatomy (the Revyline shape) |
| 90 s+ / episode series | The 60 s shape, plus a cold open recap of the previous episode in 3 s |
| Carousel | Slide 1 = hook, a slide per beat, the product slide at ~2/3, the last slide = the interaction |
| Story / poll | One beat per frame; the poll IS the interaction ("what does he bring her next?") |
| Live action founder | The founder plays one archetype; the cast can be friends; the proof is filmed for real |

## Files
- `references/engines.md`: 10 story engines with their product slot, the bridge types, the entrances.
- `references/interaction.md`: 10 interactions, their rules, and how answers feed the next episode.
- `references/templates.md`: product truths, world and cast, episode brief, series bible, check, read-out.
- `references/example-revyline.md`: the reference decoded into the brief template (what a full brief looks like).
- `references/precedents.md`: one line per decoded reference or posted episode.
- `references/cold-viewer-test.md`: the stranger test, how to run it with a fresh agent, pass and fail.
- `scripts/cold_pack.sh`: makes the test pack of a cut (one frame a second on sheets + the transcript).
- `scripts/sp.py`: `beats <seconds> [--serial]` (the timing grid) and `score <13 numbers>` (the check).
