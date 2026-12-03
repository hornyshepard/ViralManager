---
name: reverse-brand-identity
description: 'Reverse-engineer the identity of an existing brand you work for (your own, your employer''s or a client''s) from its public material and the files it gives you, with evidence and a blind proof: its look (fonts, colours, layouts, templates, logo) and/or its words (voice, tone). Use for "reverse engineer our visual identity / our copy", "make a brand book from what we already have", "how does the brand look / talk", "our tone of voice", "write like the brand", "don''t break what the brand has". Not for video, a new identity, cloning a site''s code, or copying a brand you do not work for.'
---

# Reverse brand identity

One road for a brand that already has a look or a voice: find every decision it made, measure it, prove we understood
it by rebuilding held-out pieces blind, and only then make anything new. The bar: the brand's own designer or social
media person looks at our piece and does not feel a gap.

**Use it for a brand you work for**: your own, your employer's, or a client who asked you to. The book is for making
that brand's next pieces consistent. It is not a way to copy another company's identity, and its demo pieces are never
published as the brand's without the brand's yes.

This skill is a router with two chapters, one for the look and one for the words.

## Pick the part

| The person asks | Read | Builds |
|---|---|---|
| The look: "visual identity", "how does the brand look", "brand book" (visual), "collect everything visual", before a static, ad or carousel for the brand | `reference/look.md` | `$B/visual/`, `VISUAL.md`, `tokens.json` |
| The words: "copy", "how does the brand talk", "tone of voice", "brand voice", "analyse the texts", "write like them", before any copy for the brand | `reference/words.md` | `$B/copy/`, `VOICE.md`, the style check |
| Both, or unclear ("brand book", "understand the brand", "don't break what they have", a new client) | both, look first | one book: `VISUAL.md` + `VOICE.md`, one `review.html` |

When both run: the look's phase 2 collects the corpus once (site, the brand's files, OCR of text in pictures), and the
words part starts at its own phase 2 on the same manifest. If it is unclear which part the person wants and the job is
large, ask one short question; otherwise run both.

## Shared by both parts

- **Brand folder** `research/<brand>/identity/` (`$B`), relative to the folder you work in: one manifest, one rule
  shape with statuses and eras: `reference/rules-schema.md`, read it first.
- **Skill folder** (`$V` and `$C` in the chapters; both are this skill's folder). All scripts are in `scripts/`. Agent
  briefs: `agents/look/*.md` and `agents/words/*.md`; each part's `_common.md` goes to every agent of that part.
- **Who wins.** The person's words in the chat and their standing rules (CLAUDE.md, AGENTS.md or similar), then this
  skill. Inside the brand: what the brand wrote down (`official`), then what it does consistently now (`decided`),
  then our reading (`inferred`).
- **Scope.** Static only for the look: site, static ads, posts, carousels, stories, highlights. Text only for the
  words: no speech from videos.
- **What it is for.** A book the brand's team can work from, and demo pieces that show we understood it. Nothing is
  posted for the brand by this skill.

## The blind proof (both parts, never skipped)

Held-out pieces are hidden from every measurer. The look rebuilds 4-6 of them from their content and the book; the
words write 10 held-out texts from the book plus the facts only (never the original wording). A fresh judge agent
picks the original in each shuffled pair. **Pass:** the judge is right on no more than 60% of pairs, and no attribute
fails the numbers (`proof_compare.py` for the look; the style distance of `copy_proof.py` inside the range of the
brand's own held-out texts for the words). A fail sends the named attributes back to their measurers. Details in each
chapter, phase 6 (look) and phase 5 (words).

## Needs

- Python 3 with numpy and Pillow; Node 18+ with `playwright-core` installed in the folder you run from
  (`npm i playwright-core`, then `npx playwright install chromium`) for the site crawl and the font match.
- macOS for the OCR step (`scripts/ocr.swift` uses Apple's Vision framework through `swift`). Elsewhere, skip `--ocr`
  and add the words by hand.

## After the book

- New statics, ads and identity pieces follow `VISUAL.md` and are checked against `tokens.json`, in whatever design
  tool you use. New copy is checked with `scripts/stylometry.py $B --surface <surface> --text "<line>"`.
- Record every yes or no on a rule in `$B/picks.json`, with the reason. Everything stays in local files.

## What this skill never does

- Ask the brand anything on its behalf, log in to its accounts, or use a login that is not yours.
- Scrape social networks or download other people's posts. Social pieces come in as files the brand or the person
  gives (exports, the brand's own downloads, screenshots they may take).
- Pay, generate pictures or video, or post. It is free apart from Claude tokens: say roughly how many agents will run
  before measuring (look: usually 10-13; words: 10-12).
- Download fonts or files from piracy or unknown mirror sites.
- Treat a customer photo, a repost, a collab or customers' words as the brand.
- Count a held-out piece before the proof.
