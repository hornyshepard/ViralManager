---
name: vetto-content-method
description: Plan, write prompts for, check and adapt any image, video, animation, carousel or post for Vetto and FeedMe, short or long, native or cinematic, viral or plain. Use whenever someone asks to make, remake, adapt, storyboard, script, prompt or review content, to build a persona or character sheet, to write a Seedance or image prompt, to cut a long piece into clips, or asks "how should we make this". Routes the request to a playbook in method/ and runs its checks. It does not generate anything by itself.
---

# Vetto content method

The whole method lives in `method/` (read `method/README.md` once). This skill is the way in: it finds the right playbook, fills the sheets, runs the checks, and stops before any paid call.

Talk to the team in plain Romanian: say what happened, what it costs, what they need to decide. Prompts, notes and files are English. The team decides; propose, never impose. Content has precedents, not rules: say "starting point", show the status and the evidence of a note, and offer a test when sources disagree.

## Before anything

- **Paid calls need a yes.** Show the estimate (use the prices in `method/notes/routes/route-cloudflare-today.md` and `method/notes/10-post/cost-ledger.md`) and wait. No automatic retries. Report the total after.
- **Logo, mascot (BLOB) and brand fonts are optional and off** until a person ticks them. Never add them by default.
- **Original adults only.** No celebrities, no "real customer". Real footage of a person: the team decides; never work around a provider's safety filter (see the `character-swap` skill).
- **AI label** on realistic content; record `is_ai: true`.
- Never print keys. Do not edit the live checkout; do not merge or restart (vetto-ops does).

## The loop

1. **Intent.** If a Radar save or reference is given, read it first (`method/notes/1-reference/read-the-source-video.md`). Fill `method/templates/01-brief.md`; ask only for what is missing. When adapting, show the original split into style, layout, copy and strategy and get a direction for each part before anything generates.
2. **Route.** Match the request to a playbook with `method/notes/0-intent/choose-the-route.md`:

| Making | Playbook |
|---|---|
| a recurring character | P01 |
| one person talking | P02 |
| 15 to 30 s multi-shot ad or sketch | P03 |
| a story or anything over a minute | P04 |
| a storyboard sheet, then video | P05 |
| static ads, carousels | P06 |
| rebuild someone's viral piece | P07 |
| anime, cartoon, stop motion | P08 |
| meme or comedy | P09 |
| food, product, ASMR | P10 |
| photos only | P11 |
| music or dance | P12 |
| our character in place of a person (photo or video) | P13 (and the `character-swap` skill) |
| a script made from a feed item, a meme, a trend or a Radar save | P14 (script card T18, comment sheet T19, script session T22) |
| an AI person shows or reviews a product (try-on, review) | P15 (UGC clip T23; facts only, never the AI person's own experience) |
| a stylised world video (Fred in PS2) from a master sheet | P16 (master sheet T20, prose clip T21) |

   Playbooks are in `method/playbooks/`. Run the producibility check (`method/notes/0-intent/producibility-check.md`) against our limits.
3. **Lock** (`method/templates/02-lock-card.md`, `method/notes/3-lock/`): cast, places, props, look mode, one light, voice, seats. Names word for word.
4. **Plates and frames** (`method/templates/03` to `05`, `08`): sheet, plate, scene still or storyboard; review the stills as a director before any video.
5. **Clips** (`method/templates/06` single, `07` timed): choose the prompt size by job. Write the full prompt. For a timed clip run:

```bash
node method/tools/check-prompt.mjs prompt.txt --duration 12
```

   Fix every error; weigh every warning. Our limits: 4 to 12 s per request, 480p or 720p, at most four reference images (three for images), first frame or references.
6. **Estimate, ask, then generate** through the Hypit and Cloudflare route (see the `hypit` skill). Draft at 480p first.
7. **Check** with `method/templates/11-qa-record.md`; repair one thing at a time, at most two retries per shot; keep a manifest (`12`).
8. **Edit and post** (`13`, `14`): takes are footage, free fixes first, captions in post.
9. **Learn.** When something is tried, write a test card (`15`) and, if a note changes, edit the note. `method/TESTS.md` lists experiments that settle contested notes.

## Finding things

- By problem: `method/INDEX.md#failures-and-fixes` (symptom, cause, one fix).
- By stage: `method/INDEX.md`. By theme (writing, UGC, the PS2 chain): `method/MAP-REMIX-AND-UGC.md`.
- A source claim: `method/sources/`. What was left out: `method/COVERAGE.md`.
- Contested notes (sources disagree) are marked CONTESTED. Do not present them as settled.

## Keeping the box healthy

After editing a note: `node method/tools/lint-notes.mjs --index` and `node --test method/tools/`. One idea per note; starting point, example, why, watch; a source line; links in sentences.
