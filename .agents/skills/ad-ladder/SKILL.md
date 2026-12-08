---
name: ad-ladder
description: 'The one entry to ideas (step 4) for any brand: a ladder of six rungs (Ben Hunt, 0 = no problem yet to 5 = buying) over TOFU / MOFU / BOFU, with 26 ideas, 11 formats, 11 compositions, 6 video structures and 6 copy kits. Every idea gets a code (R · I · F · C/V · K), whatever its source: a plan, a trend (trend jacking), a story with the product inside (story placement), a reference or the person''s own idea. Use whenever someone plans or writes ads or organic content: "fă un plan de conținut", "ce postăm pentru", "un lot de reclame", "pe ce treaptă e", "TOFU MOFU BOFU", "un hook pentru", "brief de reclamă", "pe ce trend sărim", "trend jacking", "fă-l pe trendul ăsta", "furăm formatul", "plasare de produs", "o poveste cu produsul", "un mini-serial pentru brand", "branded story", "campaign plan", or a viral post with "cum folosim asta". Use it before vetto-studio, brand-design or ad-creative make anything.'
---

# Ad ladder

Every ad or post has one job: move one person up one rung. This skill decides the rung, then the idea, the format,
the composition (or the video structure) and the copy, and writes them as a code and a brief. It works for any brand.
The examples come from our three current tests, so they show the method; they are never facts for another brand.

This is the one door to ideas. An idea can start from anything; each source below ends in the same thing: a rung, a
code, a brief the team approves, then production through `vetto-studio`.

| Source | When | Read | Code |
|---|---|---|---|
| A plan or a brief | "fă un plan de conținut", a batch, a campaign | the procedure below | `R1 · I07 · F01 · C01 · K1` |
| A trend | a trend, a sound, a meme, a creator format, a viral post to use | `references/sources/trend-jacking.md` | `R0 · TJ · <bridge> · F.. · K0` |
| A story with the product inside | product placement, a branded skit or series | `references/sources/story-placement.md` | `R2 · SP · <engine>` |
| A reference or the person's own idea | "fă ceva cu asta", their idea | the procedure below, from step 2; if it is unclear why they chose it, ask "Why this one? It would help me do 1, 2, 3." | like a plan |

Copy for any of them (more hooks, headlines, primary text, platform limits, iteration from numbers) comes from
`ad-creative`; it writes, it does not pick the idea. Hooks, scripts and iteration rules from the creative slip-box:
`references/craft-notes.md`.

Work in one folder per run: `creative/ideas/<YYYY-MM-DD>-<brand>/` of the team's Vetto folder (briefs, cards,
read-outs), with the code in every brief's file name.

**Who wins.** The team's words in the chat, then `AGENTS.md`, the team rules and memory, the brand's own facts and
voice (its Vetto test file, its voice book from `reverse-copy-identity`, its visual book from
`reverse-visual-identity`), then this skill. The framework is knowledge, not a rulebook: content has precedents, the
team decides and can veto.

## The ladder in one table

| Rung | Hunt | Schwartz | Funnel | Job of the piece |
|---|---|---|---|---|
| R0 | No problem yet | Unaware | TOFU | they recognise themselves in a scene |
| R1 | There is a problem | Problem aware | TOFU | name the problem, put a cost on it |
| R2 | Looking for a way out | Solution aware | MOFU | compare the ways out, show our mechanism |
| R3 | Found a solution | Product aware | MOFU | clear demo and answers, no pushing |
| R4 | I know, but I doubt | Product aware (doubt) | BOFU | answer the exact objection with proof |
| R5 | Buying | Most aware | BOFU | a reason to act now: real offer, real deadline |

R4 sits in BOFU by our choice (in paid social we reach it only by retargeting); Hunt calls rungs 1-4 "warm".
Offers and discounts only on R5. No hard selling below R4. People climb one rung at a time; one touch can lift them
several rungs, never in another order.

## The code

`R1 · I07 · F01 · C01 · K1` = rung · idea · format · composition (static) or `V..` (video structure) · copy kit (always
the rung's kit). Put the code on every batch item, brief and tracked link, so results can be read per rung and per idea.

## Procedure

1. **Facts first.** Read what the brand has: offer, audience, confirmed claims, partners, prices, deadlines, voice.
   In Vetto, `vetto_test_file` and `vetto_insights` for the brand. Every `[slot]` in a formula is filled only with a
   fact the brand confirmed; a slot with no fact stays out of the piece. Write the open facts as a list for the team.
2. **Diagnose the rung.** Four questions (`python3 scripts/ladder.py show --kind rungs`, `references/framework.md`,
   "Diagnose the rung"): do they feel the problem, do they know solutions exist, do they know us, what stops them.
   For a batch or campaign, cover the ladder: one live concept per rung, more where the ladder breaks (views on R0 but
   no clicks on R2 means the gap is R1-R2, not the offer).
3. **Pick the idea.** `python3 scripts/ladder.py show --rung N --kind ideas`. Then load `antialgorithm`: write "the
   default here is X" and move away from it with something only this brand has.
4. **Format and composition.** `python3 scripts/ladder.py suggest --rung N [--video]` gives working combinations;
   change them when the brand's channel or material says otherwise. Video formats take a `V`, statics a `C`.
5. **Write the copy** from kit `K<N>`, in the brand's voice (its voice book wins over the kit's wording): the on-screen
   hook, the first line, the headline, the button.
6. **Brief.** `python3 scripts/ladder.py brief "<code>" --brand "<Name>" --lang ro|en` and save it in
   `creative/ideas/<YYYY-MM-DD>-<brand>/` with the real copy filled in. It warns when an id does not fit the rung.
7. **Check.** `python3 scripts/ladder.py check --onscreen "..." --line "..." --headline "..." --rung N`: 8 words on
   the image, ~125 characters in the first line, 27 in the headline, AI tells, "up to", offers below R4, unfilled
   slots, claims about a personal attribute. Fix every FIX line.
8. **Hand off.** Statics to `brand-design` (Figma), pictures, video and pages to `vetto-studio` (the one
   entry to production), more variants of a winner to `ad-creative`, the A/B design to `ab-testing`. Each piece gets its own tracked link
   (`vetto_make_link`) with the code in its name.
9. **The team decides.** Show the plan (code, rung, hook, format, open facts), wait for a yes or a veto, record it
   (`vetto_decide` in Vetto). Nothing paid without the cost shown and a yes.
10. **Save the batch in Vetto.** Each idea the team kept is a piece, *script written*, in one batch: the first with
   `vetto_new_piece` (`subject` = the batch's name, `level` = TOFU for R0-R1, MOFU for R2-R3, BOFU for R4-R5, `batch_code`
   = a short name for the run, `made_in: claude`, `made_with: ad-ladder`, `script` = the code on its first line, then
   the brief's copy), the rest with `batch` = that code. `kind`: F02 carousel, F03 story, a video format (F04-F08,
   F10, F11) video, the rest static. Without the MCP, the same with
   `python3 tools/vetto-cost/vetto_piece.py new --brand SLUG --kind static --made-with ad-ladder --subject "..." --batch-code CODE --level TOFU --script @brief.md --state script_written`.
   Production (`vetto-studio --batch CODE`, `brand-design`) then moves those pieces on. No brand in Vetto, or no
   way to reach it: say plainly that the batch is not saved in Vetto, and give that command.

## A batch plan looks like this

| Code | Rung | Hook (on screen) | Format | Why this rung | Open facts |
|---|---|---|---|---|---|
| R0 · I03 · F04 · V02 · K0 | TOFU | Fiecare grup are un hoț de cartofi. | POV skit 12 s | broad reach, shirt seen not sold | none |
| R5 · I23 · F03 · C04 · K5 | BOFU | Drop limitat. Intră pe listă. | Story | retargeting viewers of R0-R3 | closing date |

## Files

- `data/ladder.json`: the single source (Romanian and English): rungs, ideas, formats, compositions, video
  structures, kits, worked examples, rules, the sequence of who sees what, and the three tests.
- `references/framework.md`: the whole framework in English, generated. Do not edit by hand.
- `scripts/ladder.py`: `show`, `suggest`, `brief`, `check`, `md`.
- `assets/refs/`: reference pictures only: real ads and posts by other brands from the @rodion.nadeev reel
  (`rodion-*`), Spyglass (`sg-*`) and the Pletor supplements ad library (`pl-*`, with days live). Each idea, format
  and composition in `data/ladder.json` lists its pictures under `pics`, with the source under `src`. Look at them to
  understand the idea; never use them as material, never as input to a paid generation. Our own pieces do not go here.
- `references/sources/trend-jacking.md` + `references/trend-jacking/` (mechanics, templates, post analysis, the 60
  analysed posts) + `scripts/trend-jacking/` (`tj.py`, `study.mjs`, `sc.mjs`, `process.py`).
- `references/sources/story-placement.md` + `references/story-placement/` (engines, interaction, templates, the
  Revyline example, precedents, the cold viewer test) + `scripts/story-placement/` (`sp.py`, `cold_pack.sh`).
- `references/craft-notes.md`: which notes of the creative slip-box (`creative/`) to read for hooks, scripts and
  iteration.
- `scripts/build_page.py` + `assets/page.html`: the team page (Romanian), the artifact "Scara reclamelor"; it copies
  the pictures next to the page.

To change the framework: edit `data/ladder.json`, run `python3 scripts/ladder.py md` and
`python3 scripts/build_page.py <out.html>`, then republish the artifact to its URL
(https://claude.ai/artifact/Ng5n2C2ZqNEuQ2RpGiKHEG).

## Sources

Ben Hunt's ladder as described by RBAND (rband.pro, "Ben Hunt's ladder"); Eugene Schwartz's awareness states and
sophistication via the Meta Ads Field Manual (artifact VqG9HzQ6…, modules 4 and 8); the Pletor supplements ad library
(20 angles on 5 awareness states, hook types, longevity as proof); the @rodion.nadeev reel "16 creatives for each funnel
stage" (28 Nov 2026), read frame by frame (artifact DZvm1ni9…).
