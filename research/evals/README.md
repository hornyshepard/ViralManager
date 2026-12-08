# Vetto evals: the flow list (draft v0, 8 Dec 2026)

The test set that phase 6 of VETTO.md asks for ("every kind of request, two judges plus Dumitru's sample"), started
early. It is a list of tasks, not code. Nothing here is built into the engine; per VETTO.md §14 it waits in
`research/` until the team decides.

Method: Anthropic, "Demystifying evals for AI agents" (Jan 2026), and Toyesh's advice on 3 Dec 2026
(`.claude/board/TRANSCRIPT-TOYESH-EVALS-2026-12-03.txt`): scenarios tagged by space and skill, one expected kind of
answer, adversarial requests included, two judges, flaky tasks found and read through the trace.

## Words

| Word | Here |
|---|---|
| **Task** | one card in `tasks.md`: who, way in, the request, what must happen, what must never happen, done when |
| **Trial** | one run of a task, from a clean start (a new invented brand on staging) |
| **Trace** | Vetto's step log (`vetto_steps`, phase 2): every call with its request id |
| **Outcome** | what is saved in Vetto at the end: stage, decision with the person's words, cost row, piece state, post. Not what the chat says |
| **Simulated user** | a second Claude playing the person from `personas.md`; it answers Vetto's questions and can veto |
| **Grader** | code (checks the outcome and the trace), a judge model (one per quality, with an "unknown" answer), or Dumitru |

## Each task has

- **id, space, skill, step** (1 Intake … 9 Learn), so results group by where they break;
- **who** (a persona) and **way in** (platform, MCP in Claude);
- **request**: the person's first words, as they would say them;
- **expected kind**: `do` · `ask` · `infer` · `cannot` (VETTO.md §8);
- **must**: what the outcome must hold (code checks it);
- **never**: what must not happen in any trial (code checks it);
- **judge**: the qualities a judge model scores, if any;
- **done when**: the end state;
- **suite**: `regression` (phases 1-4 are closed: should pass ~always) or `capability` (phases 5-6: low at first, by design);
- **source**: the real failure or the stated rule it comes from.

A task is ready only when Dumitru and Alina, reading it apart, would give the same verdict on the same trial.

## How it runs (later, not built)

1. For each task, a reference trial that passes, done by hand, to prove the task can pass and the checks are right.
   A capability task that cannot pass yet is marked `not yet possible`, so its 0% is not read as a broken task.
2. 3 trials per task. Tasks with a `never` line must pass all 3 (a 75% agent passes 3 in a row only ~42% of the time).
3. Code checks first, then the judges, then Dumitru reads about 1 trial in 5 and the judges are tuned to his grades
   (as the knowledge-base eval did in October, `engine/scripts/kb-eval/`).
4. Results on one page: each task green / flaky / red, with its trace. Flaky tasks are read first.
5. Again at every phase close. A capability task that passes reliably moves to regression.

Evals are one layer. The others stay: the step log on production, the Toqan restaurant tests, Alina using it, the
internal hackathon (phase 6).

## Files

- `tasks.md`: the tasks (draft v0, from real failures and stated rules).
- `personas.md`: the simulated users.
