---
name: reverse-brand-identity
description: 'Reverse-engineer an existing brand''s identity (Lebkov, Toqi, a new client) from public material, with evidence and a blind proof: its look (fonts, colours, layouts, templates, logo) and/or its words (voice, tone). Use for "reverse engineer la identitatea vizuală / la copy", "fă brand book-ul lor", "cum arată / cum vorbește brandul", "tonul lor", "să scriem ca ei", "să nu stricăm ce au". Not for video, a new identity or cloning a site''s code.'
---

# Reverse brand identity

One road for a brand that already has a look or a voice: find every decision it made, measure it, prove we understood
it by rebuilding held-out pieces blind, and only then make anything new. The bar: the brand's own designer or social
media person looks at our piece and does not feel a gap.

This skill is a router with two chapters. They were two skills until 3 Dec 2026 (`reverse-visual-identity`,
`reverse-copy-identity`); their full text, every rule and both blind proofs, is kept in the chapters.

## Pick the part

| The team asks | Read | Builds |
|---|---|---|
| The look: "identitatea vizuală", "cum arată brandul", "brand book-ul lor" (visual), "scrape la tot ce au vizual", before a static, ad or carousel for the brand | `reference/look.md` | `$B/visual/`, `VISUAL.md`, `tokens.json` |
| The words: "copy", "cum vorbește brandul", "tonul lor", "vocea brandului", "analizează textele lor", "să scriem ca ei", before any copy for the brand | `reference/words.md` | `$B/copy/`, `VOICE.md`, the style check |
| Both, or unclear ("brand book-ul lor", "înțelege brandul", "să nu stricăm ce au", a new client): | both, look first | one book: `VISUAL.md` + `VOICE.md`, one `review.html` |

When both run: the look's phase 2 collects the corpus once (site, social, OCR of text in pictures), and the words part
starts at its own phase 2 on the same manifest. If it is unclear which part the team wants and the job is large, ask
one short question; otherwise run both.

## Shared by both parts

- **Brand folder** `research/<brand>/identity/` (`$B`), one manifest, one rule shape with statuses and eras:
  `reference/rules-schema.md`, read it first.
- **Skill folder** `.agents/skills/reverse-brand-identity/` (`$V` and `$C` in the chapters; both are this folder).
  All scripts are in `scripts/`. Agent briefs: `agents/look/*.md` and `agents/words/*.md`; each part's `_common.md`
  goes to every agent of that part.
- **Paths** are relative to the Vetto main checkout (`/Users/dumitrubabara/Downloads/ViralManager`).
- **Who wins.** The team's words in the chat, `AGENTS.md`, the team memory, then this skill. Inside the brand: what
  the brand wrote down (`official`), then what it does consistently now (`decided`), then our reading (`inferred`).
- **Scope.** Static only for the look (Dumitru, 1 Dec 2026): site, static ads, posts, carousels, stories,
  highlights. Text only for the words: no speech from videos. Video belongs to the video skills.
- **What it is for.** A showcase (Lebkov first): what Vetto understands about a brand. Nothing is posted for them.

## The blind proof (both parts, never skipped)

Held-out pieces are hidden from every measurer. The look rebuilds 4-6 of them from their content and the book; the
words write 10 held-out texts from the book plus the facts only (never the original wording). A fresh judge agent
picks the original in each shuffled pair. **Pass:** the judge is right on no more than 60% of pairs, and no attribute
fails the numbers (`proof_compare.py` for the look; the style distance of `copy_proof.py` inside the range of the
brand's own held-out texts for the words). A fail sends the named attributes back to their measurers. Details in each
chapter, phase 6 (look) and phase 5 (words).

## After the book

- New statics, ads and identity pieces go through `brand-design` (Gate 1 reads `VISUAL.md`, Gate 7 checks against
  `tokens.json`). New copy is checked with `scripts/stylometry.py $B --surface <surface> --text "<line>"`.
- Record every yes or no on a rule in `$B/picks.json`, with the reason.

## What this skill never does

- Ask the brand anything, log in to their accounts, or use a login that is not ours.
- Pay, generate pictures or video, or post. It is free apart from Claude tokens: say roughly how many agents will run
  before measuring (look: usually 10-13; words: 10-12).
- Download fonts or files from piracy or unknown mirror sites.
- Treat a customer photo, a repost, a collab or customers' words as the brand.
- Count a held-out piece before the proof.
