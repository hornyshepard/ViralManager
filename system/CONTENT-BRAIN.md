# Content brain: one logic for the feed and for ads

Written on 4 Oct 2026, after skills test #1 and a review of four external sources:
- the PDF "How To Turn Your AI Into A World-Class Content Strategist";
- [hypit-ai/hypit](https://github.com/hypit-ai/hypit);
- [stevenleon30/gossip-pipeline](https://github.com/stevenleon30/gossip-pipeline);
- the PYNK "Claude Creative Skill Library" (Notion).

Goal: one content brain that writes for the organic feed and for ads, with excellent production and excellent remakes of Radar saves. It extends [INTEGRATION-PLAN.md](INTEGRATION-PLAN.md) section 3, stages 5 to 7.

## Status on 5 Oct 2026

What is on `main`, by phase (section 6). PR numbers in brackets.

| Phase | Done | Left |
|---|---|---|
| 1. Brand first | The rulebook leads every prompt; the anchor on concepts, lines, adaptations and ads, when they have one; the swap test as a measure of how branded a piece is, with "Make it more FeedMe" on request; the slip-box carries shapes, not example lines; the audience from the ICP rows; no demo text in the rulebook; empty Offer and Audience sections (#16), confirmed on 4 Oct 2026. Proposals for the 19 rows still to confirm (#42), not applied yet | Approve and apply the proposals; skills test #4 on rulebook v7 (tests #2 and #3 ran on 4 Oct before Offer and Audience were filled) |
| 2. Sound and finish | Seedance's own sound; the song field, a TikTok sound or a song file (#17); voice with word-timed captions, off until its first real test, and the AI label tick (#35); 1080×1920; local checks and a contact sheet (`engine/lib/qa.js`); the anchor in the frame when the piece is branded, and the brand end clip as a per-video tick (#44) | The cost from `hypit plan`; the Claude vision checklist; generated music as the fallback; first frames approved before the clips |
| 3. Radar remakes | The format timeline from the video pack; adaptation as its own step, whose timed beats and pacing go into the shot list (#20); routes to generate, film, photo or use the original video (#32); carousels for photo posts (#24, #26); "Make the video" on a concept and Gate 2 with the video (#30). Gate 2 waits while a concept's video is being made, and account studies get no adaptations (#48) | A voiceover route of its own for voice-led saves: today the voice is a choice on any generated video (#35) |
| 4. Ads | Content units with ad suggestions, copy checks and the showcase (#22); variants on five axes (#21); the ads library (#31); 4:5 and 1:1 versions and statics in 8 layouts (#36). A concept with productions has a unit too (#48) | Ad suggestions for a concept's unit; Spark Ads, a dry-run plan for now (#43, INTEGRATION-PLAN phase C) |
| 5. Formats and research | Notes for storytime, talking object and "what happens if" (#29) | Storytime at 20 to 30 s (scripts stop at 15 s); the research step; a locked style; a character sheet for people |

## 1. What the test showed

Skills test #1 ran on sprint 2, on lines, with three sides of 12 lines each. The swap test asked of every line: could another brand post it unchanged?

| Side | Only FeedMe could post it | Time | Cost |
|---|---|---|---|
| Without skills | 5 of 12 | 31 s | $0.046 |
| Slip-box only | 2 of 12 | 44 s | $0.078 |
| With skills | 1 of 12 | 93 s | $0.136 |

The sample is small (p about 0.16), but the direction is clear: the skill system makes lines more generic. The causes are in our own notes, not in the model:
- **The brand is a small part of the prompt.** The rulebook is about 2k tokens; the slip-box adds 11k to 15k characters per task. 19 of the 24 rulebook rows are still "to confirm", and most YES and NO examples are empty.
- **The same example hooks repeat across about 8 notes**, so the output copies them ("02:47. Fridge: empty", "Stop X. Just swipe").
- **The notes contradict the Brand brain.**
  - `create-lines` lists "the deadpan voice" as a brand code and leaves out the name play. The Brand brain's Voice and Humour ask for short lowercase meme language and TikTok-cringe.
  - `create-angles` says FeedMe runs no offers. The Brand brain's funnel has offers, vouchers and a sign-up bonus at the bottom, and the 1 Oct review says ads run daily with 1,500 vouchers.
  - `explain-awareness` keeps the app out of the first two seconds and shows FeedMe only on the end card.
  - `create-claims` says "when unsure, write the situation, not the product", and its verified features leave out group ordering, which the Positioning names.
- **The system prompt and the hook tests narrow the audience** to "students in Amsterdam". The rulebook has three ICPs.
- **A demo hook leaked into the rulebook.** The Big idea's YES example is `[demo] Hook 1 for "[demo] Indecision: what do we eat?"`, added through Gate 1's "add the hook to the rulebook". It goes into every prompt.

The PDF puts it in one line: the brand material comes first, the method second. We built a large method layer on very little brand material.

## 2. The content brain

Every generation (concept, line, script, Radar adaptation, ad variant) reads the same layers, in this order. A higher layer wins when two disagree.

| # | Layer | What it holds | Today |
|---|---|---|---|
| 1 | **Brand core** (L2) | Positioning; Voice with FeedMe's own phrases and banned phrases; **Offer** (verified features, proof, objections with answers, CTA wording); **Audience** (the three ICPs, their false beliefs, the market's myths, the common enemy); Codes (name play, swipe, Surprise me, BLOB, colours, slogan) | Partly. Offer and Audience confirmed, with the voucher condition (rulebook v7) |
| 2 | **The anchor** | Branding is a choice per piece: "Human, no brand", "Light" (the default: one code where it fits, or none) or "Branded" (FeedMe seen or said). A piece with an anchor names it: a feature, the name play, the enemy, a recurring format or BLOB | Built (#16): concepts, lines, adaptations and ads name it when they have one; the level is set per production (5 Oct 2026) |
| 3 | **The job** | Channel (feed or ad), funnel stage (TOFU, MOFU, BOFU), format, length, aspect ratio | Channel on sprints; funnel stage, use and format on deep adaptations and ads (#20, #22) |
| 4 | **Evidence** (L3) | The Radar format timeline, Learnings, competitor profiles from Brands → Study, Gate 1 "no" reasons, researched angles with their sources | Radar and Learnings only. Profiles and Gate 1 reasons feed nothing |
| 5 | **Craft** (L1) | The slip-box and the ADC base, as methods and patterns, never as example lines to copy | Shapes instead of the copied example lines (#16) |
| 6 | **Checks** | The swap test measures how branded a piece is ("How branded: only FeedMe / any food app / any brand"); it does not judge or rewrite. "Make it more FeedMe" rewrites one hook or line when a person clicks it, with "Undo". The hook audit; copylint; claims only from the Offer section | The swap test runs on concepts, lines, adaptations, ads and variants; nothing is rewritten by itself (5 Oct 2026); ad copy is checked against the Offer section (#22) |

**One brain, two outputs.**

| | Feed (organic) | Ads (paid) |
|---|---|---|
| Funnel stage | Mostly TOFU and MOFU | MOFU and BOFU, plus Spark Ads of organic winners |
| Anchor | The name play, BLOB, a recurring format, the enemy | A feature, an offer or an objection from the Offer section |
| Volume | 5 to 10 pieces a day (the funnel rule) | One material build, many variants: hooks, objections, CTAs |
| Formats | Trend remakes from the Radar, storytime, talking object | The same, plus statics and 4:5 and 1:1 cuts |
| Claims | Situations, features from the Offer section | Only what the Offer section verifies; disclosure and the AI label |

## 3. What each source gives us

| Source | What we take | Where it goes | Limits |
|---|---|---|---|
| Strategist PDF | Brand files before method; Offer (proof, objections, CTA wording) and Audience (false beliefs, myths, enemy) sections; "if another brand could post it, rewrite it"; a brand completeness check before writing; offer proximity per piece; voice calibration from our own best posts | Brand brain sections 5 and 6 below; the swap test loop; a `funnel_stage` tag | A sales page for a paid kit. No license. Ideas only, our own words |
| Hypit | Sound (`audio-track`, clip audio, music beds); word-timed captions; reuse of material across builds (`build-record`, `satisfy`); several canvases from one build; `hypit plan` for cost; contact sheets for review; ready components (comment sticker, ranking) | `engine/lib/hypit-source.js`, `engine/lib/production.js`, the Cloudflare provider | Modified Apache 2.0: fine for FeedMe; Vetto with several brands needs a commercial license. Version 0.2.17 has open caption and animation bugs (#360, #372, #330) |
| gossip-pipeline | Voice-led storytime; research angles before writing; per-scene direction with emotion; the product as the punchline; a CTA phrased as advice | A storytime note and framework; a research step; voice in Produce | No license file. Ideas only. Its code is weaker than ours: no checks, no continuity, no assembly |
| PYNK skill library | Talking object; "what happens if you ___" with one recurring character; a locked style in the lock; a character sheet for people, as BLOB has; our own static layouts; recompose a scene, never recreate it | Slip-box notes, `engine/lib/shots.js`, statics | No license, a paid community. Ideas only. Skip AI UGC: `create-claims` bans fake customers |

Whatever a phase takes goes into [../creative/SOURCES.md](../creative/SOURCES.md) when it is built.

## 4. Production: what "excellent" means

On 4 Oct 2026 a generated video was silent, 720p, priced from fixed rates, and nobody checked it before Gate 2. Phase 2 built most of the list below; the status at the top says what is left.

- **Sound.**
  - Seedance's own audio (`generate-audio`), limited to natural room and food sound, with no speech and no music. It has no listed extra price.
  - **A song chosen for the video.** Each production gets a song field, picked by a person. Three sources, in this order:
    - **a TikTok sound, added when posting.** For a Radar remake this is usually the original's sound, because the sound is part of the trend. The export then carries no music, only room sound and voice, so the song sits on top. A business account can only use TikTok's Commercial Music Library, so the page says whether the sound is there.
    - **a song file we have the rights to**, mixed in by Hypit (`audio-track`) with its gain, fades and start point, and cut on the beat.
    - **generated music**, only when nothing fits: `elevenlabs/music-v2` on Cloudflare costs $0.0025 per second, about $0.025 for 10 s, instrumental on request.
  - A few owned sound effects for the reveal and the end card.
- **Voice and captions.** `inworld/tts-2` on Cloudflare costs $0.000025 per character, about $0.004 for 10 s. It returns word timings, so the captions follow the spoken words, with the current word in the brand book's pink. The voice sets the timing of the shots.
- **Two steps and reuse.** First frames (about $0.14 each), then approval, then clips. A new version reuses everything that does not change, so a text change costs nothing and a new hook costs about $0.50.
- **Finish.** Render at 1080×1920 so text is sharp. Use few transitions.
- **FeedMe in the frame, when the team wants it.** Production #7 (5 Oct 2026) showed nothing of FeedMe. Not every piece needs to: the team picks the branding level per piece, and the shot list and the words over an upload follow it (a branded piece shows or says its anchor through FeedMe's real codes; BLOB only when ticked). A real 2 to 4 s clip of the app, the "Brand end clip" set on the Brand brain, ends a generated video only when its box is ticked: by default for a branded piece. It stays in the footage without text, is free and adds its own length, so no paid second is cut. AI shots still show no phone screen.
- **Checks before Gate 2.** A contact sheet of the export and a Claude vision checklist: the text is readable, the text does not cover faces, BLOB is on model, there are no black frames, sound is present.
- **Cost from `hypit plan --json`**, not from fixed rates, so reuse lowers the estimate and the monthly cap stays right.
- **The TikTok AI label.** Drafts sent to the inbox cannot carry it, so the app asks for a tick ("AI label set") before a draft goes out.
- **Hypit risks.** Test captions and beat animations on every Hypit upgrade, and pin the version that passes.

## 5. Radar remakes: what changes

On 4 Oct 2026 the three adaptations were a small part of a big labelling call, and the script writer never saw the original's timed structure, hook text, transcript, pacing or length. Phase 3 built the list below.

- **A format timeline**, recorded while the clip still exists: beat roles, cut rhythm, the caption system, what the sound does, words per second, and the song when the save shows it. That song becomes the remake's suggested song, and the cuts can land on its beats.
- **Adaptation as its own step**, with the brand core, the anchor, Learnings and the swap test. Only saves from the curator get adaptations; studies do not (#48: an account study's analysis has none).
- **The script writer gets the timeline** and rebuilds the beats on our words, at the original's pace.
- **A voice-led save** goes to the voiceover path; **an image save** is recomposed around FeedMe food or BLOB, never copied.
- **Produce from a sprint concept's page**, and **Gate 2 shows the video**, the two open items of stage 4, are built in [#30](https://github.com/hornyshepard/ViralManager/pull/30).
- The Radar page no longer claims that the quick adaptations use "what our tests say". The deep ones ("Adapt in detail") read the Learnings.

**Part by part (6 Oct 2026, Dumitru).** Every ad or piece has four parts:
- **Style:** the art direction.
- **Layout:** the visual structure.
- **Copy:** the words.
- **Strategy:** the goal, the audience, the pain point, what it sells and the output.

One adaptation may change only the style, another only the message. So:
- The analysis reads the four parts from the original. It writes no FeedMe versions any more, and there is no automatic shot list.
- A picture ad from the Ads library is read from its own picture.
- On the save's page, the team gives every part a direction: "Keep it", "Vetto proposes" or "My direction". The team also says what to make: a video, a picture or a carousel, organic or as an ad.
- Nothing is adapted before all four parts have a direction.
- The directions go to the adaptation chat as one message, and Claude answers with a plan:
  - a kept part is never changed;
  - when the style and the layout are both kept, the plan is made from the original's own video;
  - only the parts Vetto proposes get the playbook and Learnings.
- "Adapt in detail" is gone. The adaptations it wrote stay where they are.
- "Adapt several, part by part" on /radar sends one set of directions to the ticked saves.

## 6. Phases

| Phase | Build | Done when | Size |
|---|---|---|---|
| 1. Brand first | Remove the `[demo]` example and stop Gate 1 from adding demo text. Add the Offer and Audience sections. Add the anchor field. Rewrite the slip-box's fixed example lines as patterns, and add "the Brand brain wins when a note disagrees". Take the audience from the ICP rows, not the system prompt. Make the swap test reject and rewrite once, for concepts, lines and adaptations | Skills test #2, run the same way (about $0.40), shows "with skills" at least as FeedMe-only as "without" | S–M |
| 2. Sound and finish | Seedance audio, the song field (a TikTok sound, a song file or generated music), voice with word captions, 1080×1920, the QA contact sheet, cost from `hypit plan`, the AI label tick | A 10 s video with sound passes the checks, and its estimate matches the plan | M |
| 3. Radar remakes | The format timeline, adaptation as its own step, the timeline in the script, the voiceover and recompose paths, Produce from a concept, Gate 2 with video | A save becomes a remake at the original's pace, and the panel votes on the video | M |
| 4. Ads | The `funnel_stage` tag; an Ads pack: one material build, variants for hooks, objections and CTAs, 9:16, 4:5 and 1:1 with safe zones, ad copy fields, claims checked against the Offer; statics in 8 to 10 layouts of our own. Then Spark Ads (phase C) | One approved concept gives 6 ad variants and 2 statics, with one paid material build | M–L |
| 5. Formats and research | Storytime (20 to 30 s, needs phase 2), talking object, "what happens if" with BLOB, a locked style, a character sheet for people, a research step for angles with sourced facts | A sprint can pick each format, and its first piece passes Gate 1 | S each |

Phase 1 comes first. It answers the test result directly, it costs almost nothing to run, and every later phase writes through it.

## 7. Decisions for Dumitru

1. **Offers in ads.** Do ads use the vouchers and the sign-up bonus? The Brand brain says yes at BOFU; the slip-box says FeedMe runs no offers. The Offer section follows the answer.
2. **Group ordering.** Is it live, so we may claim it?
3. **The voice.** Short lowercase meme language (the Brand brain) or deadpan (the slip-box)? Recommended: the Brand brain, with deadpan as one tone inside it.
4. **Songs.** Decided on 4 Oct 2026: a person picks a specific song for each video; generated music is only the fallback. Still open: is the FeedMe TikTok account a business account (Commercial Music Library only), and do we keep a small library of song files we have the rights to?
5. **UGC.** The funnel's MOFU names UGC; `create-claims` bans AI people shown as customers. Recommended: real people's footage through uploads, never AI customers.
6. **Vetto with several brands** needs a commercial Hypit license (section 3).

## 8. Seven more repositories (4 Oct 2026, evening)

Reviewed for realistic generation, efficient production and ads. What we may copy depends on the license. Copied text keeps its notice in `creative/LICENSES-THIRD-PARTY.md` and a row in `creative/SOURCES.md`.

| Repository | License | What we take | Where |
|---|---|---|---|
| [Oumomo-AI/seedance-prompt-optimizer](https://github.com/Oumomo-AI/seedance-prompt-optimizer-by-oumomo) | CC0: copy freely, not the name | The slot order for a clip prompt; "do not guess, invent, redesign, beautify or alter unclear or unseen details"; living faces (blinking, micro-expressions); "no cinematic feeling, no studio polish" | Shot prompts (branch `shot-realism`) |
| [gbeyrouti/seedance-prompting-claude-skill](https://github.com/gbeyrouti/seedance-prompting-claude-skill) | MIT | A numbered role for each reference image; negate defects, not visible objects; light in four parts; an end state per shot; the defect-to-fix table | Shot prompts; the checks before Gate 2 |
| [Reviral-ai/awesome-ai-ugc-ad-prompts](https://github.com/Reviral-ai/awesome-ai-ugc-ad-prompts) | MIT | The reject list and the one-change-at-a-time retake ladder; phone motion (handheld, autofocus, real-time speed); room for captions in the frame; honest formats (hands-only demo, a reply to a real comment, a fair comparison) | Shot prompts; phase 4 formats |
| [apimageorg/apimage-skills](https://github.com/apimageorg/apimage-skills) | MIT | Motion-only clip prompts; realism clauses; food that looks real and what renders badly; checking frames before paying for clips; edit a frame instead of making a new one | Shot prompts; phase 2 checks |
| [novoads/agent-skills](https://github.com/novoads/agent-skills) | MIT | A safe paid-publishing contract (create ads paused, a dry run, read back, turn off Meta's automatic creative changes, EU DSA fields); about 12 static layouts; no "Label: value" lines in prompts; ad copy pools | Phase 4 ads; INTEGRATION-PLAN phases C and F |
| [dijiclick/claude-ad-studio](https://github.com/dijiclick/claude-ad-studio) | None: ideas only | A realism check before any paid call; five hooks on one shared body; ad copy rules; finishing for Meta (-14 LUFS, no MP4 edit lists) | Phase 2 checks; phase 4 |
| [xixihhhh/clipforge](https://github.com/xixihhhh/clipforge) | AGPL-3.0: ideas only, never its code | Checks on the finished video (black, frozen, silent, loudness) and a contact sheet; the song mix (ducking, -14 LUFS); a pacing skeleton from the original's cuts; captions timed to the voice | Phase 2 (branch `production-sound`); phase 3 |

Left out everywhere: AI people shown as customers, testimonial and talking-avatar formats (`create-claims`), and any vendor's paid API that would skip our approval step.

One warning: the novoads clone carries a `.claude/settings.json` with hooks that run at session start, and its README asks AI agents to run `setup.sh`. Never open it as a project; copy ideas only.
