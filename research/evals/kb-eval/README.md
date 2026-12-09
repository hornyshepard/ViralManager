# Knowledge-base eval (20 Oct 2026)

Which way of choosing ADC notes (github.com/hornyshepard/adc-knowledge-base, 778 Romanian zettels) gives a task
the notes that actually help it. Offline: `run.js` (here) (how to run it is at the top of that file), on a copy of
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
  Check it: `node research/evals/kb-eval/run.js agreement results/human-grades.json`.
- **Pooled.** nDCG is measured against the best notes any approach found, not the whole base.
- **The real tasks are mostly meme videos**, because that is what the team made in October. Reach is lower with
  Claude (73 distinct notes over 25 tasks, against 112 for bm25): it keeps choosing the notes that fit these tasks
  (IDE-017, STO-017, STO-008), where bm25 spread its picks by chance.

## English edition (1 Nov 2026)

On 30 Oct the base was translated into English (hornyshepard/adc-knowledge-base-en, private): the same 778 notes, ids,
skills, kinds, statuses, levels and links (checked on all 833 files with an id). Content keeps word matching (decision
of 26 Oct), so the question was only whether the same BM25 finds better notes when the notes are in the tasks' language.
`bm25-en` is today's code, unchanged, on the English edition (`KB_EVAL_EN_DIR`), the same 25 real tasks and the same
skill slots. The Romanian `bm25` run was repeated first and gave the stored ids, 40 of 40.

The judge's grades from 20 Oct are reused: 291 of the 375 notes `bm25-en` offers were already graded for their task.
The other 84 have no grade yet, so each figure is a range: every ungraded note useless (low) or all of them useful
(high). Grading them costs about $0.35-0.70 (Opus 5.5, Batch API); Dumitru said yes, but the Mac's Anthropic key was
refused, so nothing was spent and the range stays until a valid key is in `engine/.env`.

| Real tasks (25, k = 15) | P@15 | nDCG@15 | mean grade | reach | scripts | adaptations | lines and ads |
|---|---|---|---|---|---|---|---|
| bm25 (Romanian notes, today) | 0.23 | 0.32 | 0.97 | 112 | 0.27 | 0.17 | 0.33 |
| **bm25-en (English notes)** | **0.31-0.54** | **0.43-0.59** | 1.06-1.74 | 119 | 0.42-0.61 | 0.23-0.48 | 0.23-0.50 |
| bm25-bi (Romanian + English summary, 20 Oct) | 0.33 | 0.42 | 1.15 | 127 | 0.39 | 0.25 | 0.43 |
| hybrid (vectors + bm25-bi, 20 Oct) | 0.42 | 0.51 | 1.34 | 105 | 0.49 | 0.34 | 0.47 |
| sonnet-pool (Claude picks, off for content) | 0.63 | 0.77 | 1.87 | 73 | 0.76 | 0.51 | 0.70 |

- Even at its low end, the English edition beats today's word matching: useful notes 23% → at least 31%, nDCG 0.32 →
  at least 0.43. Among the notes already graded, 41% are useful. Task by task (ungraded notes counted useless): better
  on 17 of 25, the same on 3, worse on 5 (the one set of lines among them: 8 → 3 useful, 5 of its 15 notes ungraded).
- Dumitru's own 24 graded task pairs: `bm25` offers 4 of them (1 useful for him), `bm25-en` 9 (4 useful).
- `bm25-en-bi` (the English notes plus the English summaries and keywords of `bm25-bi`) could not be run: those
  summaries lived in the 20 Oct copy of the database, which is gone. Rebuilding them costs $0.10-0.31 (Haiku) plus the
  judge; not done, since the notes themselves are now in English.
- No cost per generation: still word matching, 14 ms.
- The campaign room is unchanged: `kb.forStep` gives the same notes, in the same order, on both editions for all 15
  steps. `kb.forCampaign` now shows Claude the English catalogue; not measured again.

Decision: the engine reads the English edition (`ENGINE_KB_LANG`, `en` by default; `ro` goes back). The Romanian one
is read while the English one cannot be cloned (a private repository: `ENGINE_KB_TOKEN` on Cloudflare).

## What it cost

About $3.95 in total, approved by Dumitru (cap $5): the English index $0.10, vectors under $0.01, translation $0.02,
Haiku picks $0.33, Sonnet picks $1.22, the per-skill catalogue $0.46, the judge $1.83 (batch $1.28 at half price, a one-query
check $0.06, the 59 pairs it added $0.49).
