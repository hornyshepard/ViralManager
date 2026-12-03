---
name: ad-ladder
description: 'The ad and content framework for any brand: one ladder of six rungs (Ben Hunt, 0 = no problem yet to 5 = buying) laid over TOFU / MOFU / BOFU, with 26 ideas, 11 formats, 11 static compositions, 6 video structures and 6 copy kits, each with a fill-in formula and an example. Every piece gets a code (R · I · F · C/V · K) so batches can be planned, tagged and read by result. Use it whenever someone plans or writes ads or organic content for a brand: "fă un plan de conținut", "ce postăm pentru", "un lot de reclame", "TOFU MOFU BOFU", "pe ce treaptă e", "scara lui Ben Hunt", "awareness stage", "ce format să folosim", "formule de copy", "un hook pentru", "brief de reclamă", "ad framework", "content framework", "campaign plan", and for the three current tests (Hongry Royalty shop, affiliate links, Nine of Cups). Use it before vetto-studio, brand-design-filter, hypit or ad-creative make anything, so each piece knows its rung, idea and job.'
---

# Ad ladder

Every ad or post has one job: move one person up one rung. This skill decides the rung, then the idea, the format,
the composition (or the video structure) and the copy, and writes them as a code and a brief. It works for any brand.
The examples come from our three current tests, so they show the method; they are never facts for another brand.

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
6. **Brief.** `python3 scripts/ladder.py brief "<code>" --brand "<Name>" --lang ro|en` and save it in the job folder
   with the real copy filled in. It warns when an id does not fit the rung.
7. **Check.** `python3 scripts/ladder.py check --onscreen "..." --line "..." --headline "..." --rung N`: 8 words on
   the image, ~125 characters in the first line, 27 in the headline, AI tells, "up to", offers below R4, unfilled
   slots, claims about a personal attribute. Fix every FIX line.
8. **Hand off.** Statics to `brand-design-filter` (Figma), pictures and video to `vetto-studio` or `hypit`, more
   variants of a winner to `ad-creative`, the A/B design to `ab-testing`. Each piece gets its own tracked link
   (`vetto_make_link`) with the code in its name.
9. **The team decides.** Show the plan (code, rung, hook, format, open facts), wait for a yes or a veto, record it
   (`vetto_decide` in Vetto). Nothing paid without the cost shown and a yes.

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
