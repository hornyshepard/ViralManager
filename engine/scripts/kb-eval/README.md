# Knowledge-base eval (20 Oct 2026)

Which way of choosing ADC notes (github.com/hornyshepard/adc-knowledge-base, 778 Romanian zettels) gives a task
the notes that actually help it. Offline: `scripts/kb-eval.js` (how to run it is at the top of that file), on a copy of
the live database. The numbers are in `results/REPORT.md`; the queries in `queries.json`.

## Why

Before this, `kb.inspiration` ranked the notes with BM25 over 6-letter word prefixes, while the tasks are in English
and the notes in Romanian. In the live log, only 43 of the 778 notes had ever been cited, and STO-008 alone in 29
generations. For the campaign idea "group food ordering app, students hungry", the Big Idea notes matched only on the
word "idea".

## What was compared

40 queries:
- **25 real tasks** from `generations.prompt` in the live log (`build-queries.js`): 11 scripts and variants, 12 adaptation
  chats and remixes, 1 set of lines, 1 set of ads. Only the part specific to the task is kept (the save's format, why it
  holds attention, the adaptation, the hook, the team's last message); the rulebook and the playbook are the same in
  every prompt. Each approach offers 15 notes in the caller's mix of skills (`PURPOSES`).
- **15 campaign-room steps**, written in English for the room being designed (business problem, insight, positioning,
  brief, big idea, idea evaluation, channels, paid ads, outdoor, merch, event, creators, measurement), plus the audit's
  two examples. Each approach offers 10 notes from the whole base.

Approaches: `bm25` (today), `bm25-ro` (the task translated into Romanian first, Haiku 5.5), `bm25-bi` (each note also
carries an English summary and keywords, made once by Haiku 5.5), `vec` (bge-m3 vectors on Cloudflare, cross-lingual),
`hybrid` (vec + bm25-bi, reciprocal rank fusion), `claude-haiku` / `claude-sonnet` (Claude reads the catalogue of all
778 notes, title and one-line idea, and picks), `sonnet-pool` (`lib/kb-pick.js` for content, behind `ENGINE_KB_PICK=all`: Sonnet 5.5 sees
only the catalogue of the task's own skills), `curated` (`kb.forStep`: the notes MAP-001 and the skills' agent routes name
for the step) and `curated-vec` (the same notes ordered by vec).

The judge: Claude Opus 5.5 grades every (task, note) pair any approach offered, 0 to 3, with a fixed rubric
(`RUBRIC` in `kb-eval.js`), blind: the notes come shuffled and it never sees which approach offered them. 2,204 pairs.

## Results

| | word matching (bm25) | best without Claude (hybrid) | Claude Haiku 5.5 | Claude Sonnet 5.5 |
|---|---|---|---|---|
| Real tasks: useful notes (grade 2-3) among the 15 | 23% | 42% | 45% | **63%** (not shipped: see below) |
| Real tasks: nDCG@15 | 0.32 | 0.51 | 0.61 | **0.77** |
| Campaign steps: useful notes among the 10 | 33% | 55% | 76% | **88%** |
| Time per task | 13 ms | 170 ms | 2-4 s | 2 s |
| Cost per task, catalogue cached / not cached | 0 | under $0.0001 | $0.01 / $0.07 | $0.01 / $0.07 (script), up to $0.27 (whole base) |

By kind of task (useful among 15): scripts 27% → 76%, adaptations 17% → 51%, lines and ads 33% → 70%.

For the campaign steps the base's own curation (`curated`, free and instant) already doubles today's precision
(33% → 64%) and is very good where the base covers the step (positioning, events, creators, outdoor, channels: 90-100%).
It is weak for merch (0-30%), which the base hardly covers; Claude over the whole base reaches 60-80% there.

What did not work: translating the task into Romanian helped little (23% → 29%) and costs 2-5 s; the English index
helped some (33%); vectors alone reached 41%.

## How far to trust it

- **The judge is consistent.** 149 notes already graded in the batch were graded again in a different context: 83% got
  the same grade, all within one point, mean change -0.08.
- **The judge is an LLM, and so is the winner.** An Opus judge may prefer what Sonnet picks, so Dumitru graded a blind
  sample of 40 pairs himself (page "Scorul notelor ADC", all in Romanian: the task as the eval translated it for
  `bm25-ro`, the note as it is in the base; his grades in `results/human-grades.json`). Agreement is weak:
  same useful / not useful on 23 of 40 (58%), within one point on 31 (78%), weighted kappa 0.24. He is more generous:
  25 of his 40 answers are "yes, with a little adapting" (2), including 6 of the 10 notes the judge called useless. The
  direction still holds, flattened: notes the judge gave 0 got 1.6 from him on average, notes it gave 3 got 2.1.
  On the pairs each approach offered (3 to 15 pairs each, so read it as a direction): word matching is his lowest
  (useful 25% on tasks); on the campaign steps the curated notes (4 of 4 useful) and Claude's picks (Haiku 4 of 4) are his
  highest; on content he does not separate Claude (56-67%) from vectors (70%) or the English index (60%).
  **Decision (26 Oct 2026): campaigns only.** The campaign room gets Claude's pick (`kb.forCampaign`) with the curated
  notes as the fallback (`kb.forStep`); content keeps word matching, with Claude's pick behind `ENGINE_KB_PICK=all`.
  Check it: `node scripts/kb-eval.js agreement results/human-grades.json`.
- **Pooled.** nDCG is measured against the best notes any approach found, not the whole base.
- **The real tasks are mostly meme videos**, because that is what the team made in October. Reach is lower with
  Claude (73 distinct notes over 25 tasks, against 112 for bm25): it keeps choosing the notes that fit these tasks
  (IDE-017, STO-017, STO-008), where bm25 spread its picks by chance.

## What it cost

About $3.95 in total, approved by Dumitru (cap $5): the English index $0.10, vectors under $0.01, translation $0.02,
Haiku picks $0.33, Sonnet picks $1.22, the per-skill catalogue $0.46, the judge $1.83 (batch $1.28 at half price, a one-query
check $0.06, the 59 pairs it added $0.49).
