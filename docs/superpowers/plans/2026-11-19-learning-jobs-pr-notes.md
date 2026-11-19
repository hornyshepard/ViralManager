# Learning jobs: predictions, scoring, the nightly job, memory, the replay, learners, rubric, precedents, autonomy L0-L2

Source for the PR body. Plan: `docs/superpowers/plans/2026-11-19-learning-jobs.md` (Tasks 1-13). Branch
`claude/learning-jobs`, on top of port-carousel, port-radar (`lib/spend.js`), pr3-market and port-publish
(`lib/checkpoints.js`). Dev only. Learning is off for every brand. Nothing posts to TikTok.

## Summary

- **Gate** (T1): `learning_mode` is a `brand_settings` row, off by default. With it off, nothing below runs or shows:
  no prediction, no nightly job, no `learning` key in `liveData`, `teamChoices` byte-equal. Three new tables
  (`learning_snapshots`, `learning_proposals`, `learning_prompts`). `predict/rank` and `predict/score` are ledger kinds.
- **Predict** (T2): `predict.forSet` ranks a set's options with one model call (OpenRouter, through `ask()` and
  `routeModel`) before a person picks. It is wired into `lib/daily-set.js`; the daily-option key `k` is the option key and
  the last option has `exploration: true`. Every call first runs `spend.guard('text', ESTIMATE_USD)` and is skipped on
  `SpendCapError`. One new prompt snapshot: `learning-rank.txt`.
- **Score and calibrate** (T3): at the pick (did the top match) and at the 48h and 7d result checkpoints from
  `lib/checkpoints.js` (beat the account's median of 7-day views). No second checkpoint store.
- **Nightly job** (T4): in `scheduler.brandWork`, once a night from 03:00 brand time, only with learning on. Steps:
  metrics, outcomes, score, learn, ladder, replay (Mondays), report. A failed step leaves the day open; a rerun writes
  nothing twice. The "what I learned today" report is a template (no model call).
- **Hub** (T5): a Learn tab with the report card and the proposals waiting for a yes, only for a brand with learning
  on. `POST /learning/proposals/:id`: admins only, once, own brand only (404 otherwise).
- **Memory** (T6): past picks, edits after the pick, strong precedents and the nos, injected through `teamChoices()`.
  A no stays a no: a vetoed option may come back once, then it is blocked and never ranked first.
- **Weekly replay** (T7): last week's sets ranked again with last week's memory and with today's (leave-one-out).
- **Prompt versions** (T8): only the ranking prompt has a champion and challengers. A challenger that wins the replay
  two weeks running is proposed; the swap happens only on a yes.
- **Learners** (T9): taste (the team's picks) and results (the Radar corpus, outlier = views / creator median), with
  sentences where they disagree.
- **Rubric** (T10): per-brand label weights from the results learner plus our own 7d share and like rates, shrunk and
  clipped, updated every night without a proposal. It only nudges the predicted score.
- **Precedent proposals** (T11): where taste and results agree strongly, a precedent proposal waits for a yes.
- **Autonomy ladder** (T12): L0 suggests, L1 pre-selects (`autonomy.preselect`), L2 picks and calls the injected
  `send(piece)` once (`autonomy.autoPick`; inbox draft only). The gate is read from the ledger over 14 days. Up only on a
  yes (once a week per level); down one level by itself when the gate fails, recorded as `decide/change`.
- **Isolation** (T13): a two-brand sweep through one scheduler tick.

## Evidence

- Engine suite: 1653 tests, 1652 pass, 1 fail in the full run. The failure is the timing test
  `about 100k snapshots: hubCard and load('7d') stay well under 2 s` (3.9 s under load). Rerun alone twice:
  `test/tiktok-dashboard-load.test.js` 2/2 pass. Base before this branch: 1569 / 0.
- `cd cloudflare && npm test`: 16 / 16 pass.
- Prompt snapshots: `git diff --stat 40b1839 -- engine/test/snapshots` shows only `learning-rank.txt` added. No
  `UPDATE_SNAPSHOTS=1` run. `leftover-allow.json` unchanged.
- The 5 review-focus tests, all passing:
  1. Brand 1 with learning off: `test/learning-store.test.js` "gate off leaves liveData and teamChoices unchanged" and
     `test/learning-memory.test.js` "memory empty when gate off: teamChoices byte-equal and build() empty".
  2. Fewer than 5 posts: `test/learning-calibration.test.js` "median null below 5 posts: a checkpoint with 4 earlier
     posts is not scored".
  3. A crash halfway: `test/learning-nightly.test.js` "nightly retries after failure and does not duplicate".
  4. A veto back for the third time: `test/learning-memory.test.js` "third proposal of vetoed fingerprint is blocked".
  5. Two brands live: `test/learning-isolation.test.js` "learning isolation across two brands" (brand 1 gets no
     snapshot, proposal, prompt or score rows; the test brand's snapshot, memory, proposals, scores and Hub card carry
     none of brand 1's text, labels or production ids; a positive control checks its own history is there). The
     route's 404 for another brand's proposal is `test/learning-hub.test.js` "POST on another brand's proposal id is 404".

## Merge danger

Files outside `lib/learning/` that this branch changes (all small, all gated):

| File | Change |
|---|---|
| `engine/lib/db.js` | three `CREATE TABLE IF NOT EXISTS` |
| `engine/lib/brand.js`, `engine/lib/spaces.js` | the three tables in `BRAND_TABLES` and `BY_SPACE.core` |
| `engine/lib/ledger.js` | `REQUIRED` gains `predict/rank`, `predict/score`, `outcome/checkpoint` |
| `engine/lib/daily-set.js` | one gated `predict.forSet` call after a set is built |
| `engine/lib/decisions.js` | `teamChoices` appends `memoryLines()` when non-empty |
| `engine/lib/scheduler.js` | `brandWork`: one gated `nightly.run` call, after the trend scan |
| `engine/lib/r16-data.js` | conditional `learning` spread in `liveData` |
| `engine/public/r16/spaces/hub.js` | conditional Learn tab, `learned` and `yes` blocks |
| `engine/server.js`, `engine/routes/learning.js` | the proposals route |
| `engine/package.json`, `engine/scripts/learning.js` | the `learning` CLI |
| `engine/lib/prompts/learning.js`, `engine/test/prompts-snapshot.test.js`, `snapshots/prompts/learning-rank.txt` | the rank prompt and its one snapshot |

Watch for: another branch changing `daily-set.js` option keys (picks and predictions join on `k`), the `decide/pick`
payload shape, `teamChoices` (the snapshot rule), or `hub.js` (the parity test).

## Dev steps

- **Turn learning on for ai-news (dev, later; not done here):** from `engine/`,
  `node scripts/learning.js on --brand ai-news`. `node scripts/learning.js status --brand ai-news` shows the switch,
  the last finished night and the last report. `off` turns it off; what was learned stays.
- **Where the card shows:** the Hub space, Learn tab: "What I learned today" (calibration, 48h outcomes, the learned
  sentences, the ladder line) and the proposals waiting for a yes (precedents, prompt swaps, autonomy level-ups).
  Only admins see the approve and reject buttons.
- **Nightly job by hand:** `node scripts/learning.js run --brand ai-news` (`--force` runs it with learning off). It
  otherwise runs from the scheduler tick, once a night from 03:00 brand time.
- **Weekly replay by hand:** `node scripts/learning.js replay --brand ai-news`. It makes paid model calls (two per set,
  three with a challenger), each under `spend.guard`, and stops at a $0.50 run ceiling.
- Ranking prompt versions: `node scripts/learning.js prompt add --label <l> --file <path> --brand ai-news`,
  `prompt list --brand ai-news`.

## Owner's rulings applied

- One spend cap: every model call in `lib/learning/` runs `spend.guard('text', estimate)` and is skipped on
  `SpendCapError`. No `budget.js`, no `ENGINE_MODEL_MONTHLY_USD`. Prices come from `trace.PRICES`.
- Result checkpoints come from `lib/checkpoints.js` (`forProduction`, `forBrand`).
- The daily-option key `k` is the option key; the last option is the exploration option.
- Brand 1 stays learning off. Learning was not turned on anywhere.

## Product-owner decisions: defaults taken

1. How learning is turned on: a staff-only flag, `scripts/learning.js on`. Brand 1 stays off. **Default taken.**
2. Model cap: the plan's `ENGINE_MODEL_MONTHLY_USD=25` is replaced by the owner's ruling (the one spend cap). An
   estimate of $0.002 per rank call goes to `spend.guard`. **Default taken** (as ruled).
3. Thresholds: 5 posts before scoring, 5 samples for a lift, 0.2 lift for a disagreement, 0.3 for a precedent, 3 sets
   for a replay verdict, 10 sets for the ladder gate (70% top match, 50% unchanged, 14 days). **Default taken.**
4. Auto-drop of autonomy: drop one level without asking and say so on the card; up only on a yes. **Default taken.**
5. Veto matching: an exact fingerprint of the normalised option text. **Default taken.**
6. Replay leakage: precedents approved during the week stay in the new memory. **Default taken.**
7. Prompt versions: only the ranking prompt. **Default taken.**
8. Interim sets: the daily set feeds predictions now. **Default taken.**
9. "Good" for calibration: beating the rolling median of 7-day views. **Default taken.**
10. Rubric rates term: our own 7d share and like rates at weight 0.5 of the views term. **Default taken.**
11. A rejected prompt swap is not proposed again for that challenger; a rejected precedent is asked once more, never a
    third time; a rejected level-up is asked again the next week while the gate passes. **Default taken.**

## Deviations from the plan

- `rankPrompt` returns a string; `predict._setRanker` is the test seam. Demo answers are not recorded or replayed.
- No `budget.js`: `spend.guard` instead, plus a local replay run ceiling `RUN_CEILING_USD = 0.5`.
- The nightly hook sits after the trend scan in `brandWork`. A forced CLI run on an off brand still sets
  `last_learning_day`.
- Memory precedents come from the `precedents` table; the memory text does not count toward the writer's `MAX_CHARS`.
- The replay snapshot is saved even when the spend cap stopped it (`skipped_budget`, no sentence). The rubric is not
  applied in the replay.
- The challenger streak is stored in the replay snapshot (`challenger_wins`, `means`); one proposal per challenger id.
- `rubric.current()` reads the latest snapshot, not strictly today's.
- Lessons both sides avoid propose "didn't work", not a strong precedent. `APPLY.precedent` uses `precedents.record`
  (with a note, so memory can cite it), then `setStrength`. Lessons do not use the 7d calibration.
- Autonomy: the gate counts the team's picks of predicted sets (Vetto's own L2 picks are left out). "Unchanged" means
  no change event by a person after the pick on the carousel, static or production, and no `caption_changed: true` at
  posting; Vetto's own repaints do not count as a change. The level and its line live in `autonomy.step`, not a
  `report.js` helper. A drop is at most once a day (ledger dedupe key).
- Process: in Tasks 2, 4, 5 and 6 the code was written before or alongside the tests; Tasks 7-13 were red first.

## Known gaps (not verified)

- No real model call was made. Every ranking in the tests goes through the ranker stub; the rank prompt is checked
  only by its snapshot.
- No real metric data and no dev deploy. The nightly job, the replay and the Hub card were not run on dev or on
  ai-news.
- `autonomy.preselect` and `autonomy.autoPick` are not wired to any UI or job yet. The carousel port must show
  `preselect(set)` at L1; the publishing port must supply `send(piece)` (inbox draft only) and call `autoPick` at L2.
- The guard is called with the $0.002 estimate per rank call before the call; the real cost is then priced from
  `trace.PRICES` (`anthropic/claude-haiku-5.5` is listed). The estimate was not checked against a real call.
- Small accounts: about 14 sets in 14 days at most, so one bad week drops a level.
- During the work a shell glob deleted a scratchpad file `cli.db` (outside the repo, a test database). Nothing in the
  repo was affected.
