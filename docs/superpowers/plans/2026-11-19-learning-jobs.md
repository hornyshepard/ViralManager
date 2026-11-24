# Learning Jobs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended), or execute it inline in this session, to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build goal-brief section 6 on top of the ledger (PR #214). This covers predictions with calibration, the nightly learning job and its Hub card, the weekly replay test, the two learners (taste and results), memory, the rubric, competing prompt versions, proposals that wait for a yes, and the autonomy ladder from L0 to L2. Every part runs per brand and is off for a brand until someone turns it on.

**Architecture:** Each part of the learning loop gets its own small module under `engine/lib/learning/`. The modules read only from the ledger (`lib/ledger.js`), from `metric_snapshots`, from the radar corpus (`lib/patterns.js rows()`) and from three new brand-scoped tables. They write ledger events (`predict/*`, `outcome/checkpoint`, `outcome/followers`, `ignore/abandoned`) and a daily `learning_snapshots` row. The scheduler's `brandWork` calls one entry point, `nightly.run()`, once a day. The Hub reads `liveData().learning` and shows it only when learning is on for that brand. While the per-brand gate `learning_mode` is off (the default, and so for brand 1):
- every prompt stays byte-identical
- the Hub payload and the Hub client output stay unchanged
- no extra LLM calls run

**Tech Stack:** Node 24 ESM, Express, `node:sqlite` via `lib/db.js` (`one`, `all`, `run`, `tx`, `today`), `node:test`, OpenRouter `anthropic/claude-haiku-5.5` through `lib/claude/client.js ask()`. No new dependencies.

**Spec:** `/Users/toyesh.chakravorty/Documents/Coding/reelmill/docs/handoff/vetto-goal-brief.md`, section 6 (Q54-Q70). This plan builds on `docs/superpowers/plans/2026-11-18-learning-ledger.md` and `engine/lib/ledger.js`.

## Global Constraints

- Brand-scoped tables go into `BRAND_TABLES` (`engine/lib/brand.js`) and `BY_SPACE.core` (`engine/lib/spaces.js`). Every SQL statement on them has `brand_id = ?` bound to `B()`. `test/brand-scope.test.js` and `test/brand-isolation.test.js` must stay green.
- Brand values come only from `brandCtx()` / `getBrandContext` (`lib/brand-kit-store.js`). Nothing brand-specific goes into code.
- `engine/test/leftover.test.js` stays green. No FeedMe, €, Amsterdam or person names in code or UI copy. The UI says "your pick" or "the team's pick", never a person's name.
- The prompt snapshots in `engine/test/snapshots/prompts/*.txt` (55 files) and `exports.txt` stay byte-identical. The new prompt lives in `lib/prompts/learning.js`. It is NOT re-exported from `lib/claude.js`, and callers import it directly, as with `radar-adapt.js`. One new snapshot file, `learning-rank.txt`, is allowed.
- `test/r16-client-parity.test.js` stays green. Learning blocks, tabs and sections appear only when `D.learning` is present. `liveData` adds `learning` only through a conditional spread.
- The gate is `brand_settings` key `learning_mode`, with values `'on'` or `'off'` and default off. Read it with a direct brand-scoped query, NOT with the scheduler's `bget`, because `bget` falls back to global settings for brand 1.
- Hard rules are only money, safety and brand marks (Q70). Everything learned is a preference: soft and cited, never a hard rule.
- Daily without asking (Q54/Q60): examples, rubric weights and the memory snapshot. Waiting for a yes: strong precedents, prompt-version swaps and autonomy level-ups.
- A no stays a no. A vetoed option can be proposed again at most once, and an exploration option counts toward that one time.
- Good (Q64), in order: 7-day views against the account's rolling median, then share, like and comment rates, then daily follower change.
- Learning stays inside its brand (Q67). Nothing reads another brand's rows. Promoting a method lesson across brands is out of scope.
- Model spend is capped by `ENGINE_MODEL_MONTHLY_USD` (default `25`, the OpenRouter key cap). Every LLM call in `lib/learning/` checks `budget.allow(estimate)` first and skips when it is over the cap.
- Never post to TikTok except inbox drafts. L2 auto-pick only produces an inbox draft through the injected `send`. Posting stays off.
- Per-task test command: `cd engine && node --test --import ./test/setup.js test/<file>.test.js`. Full suite: `cd engine && node --test --import ./test/setup.js 'test/*.test.js'`.
- Test files follow the existing pattern. They `import './as-feedme.js'` (or seed a second brand), set `ENGINE_DATA_DIR` to an `mkdtemp`, and then dynamically import the libs.

## Review Focus

1. **Brand 1 with learning off:** a full suite run shows zero snapshot diffs, zero parity diffs and no `learning` key in `liveData`. Test: Task 1 `gate off leaves liveData and teamChoices unchanged`, and Task 6 `memory empty when gate off`.
2. **A brand with fewer than 5 posts, or no metrics yet:** no checkpoint is scored, the card says "not enough posts to judge yet", and nothing throws. Test: Task 3 `median null below 5 posts`.
3. **A nightly job that crashes halfway** (an LLM error, or the budget running out): earlier steps keep their events, `last_learning_day` is NOT set, and the next tick retries. A second run on the same day does not write duplicate events, because the dedupe keys handle that. Test: Task 4 `nightly retries after failure and does not duplicate`.
4. **A vetoed option comes back for the third time:** it is marked `blocked`, and the rank never puts a blocked option first. Test: Task 6 `third proposal of vetoed fingerprint is blocked`.
5. **Two brands live at once:** brand 2's nightly job, memory, rubric and proposals never read or show brand 1's ledger, picks or radar rows. Test: Task 13 `learning isolation across two brands`.

---

## Decisions taken in this plan

- **The gate is a brand setting.** `learning_mode` is a `brand_settings` row that a staff member sets per brand with `node scripts/learning.js on --brand <slug>`. A kit capability was rejected, because the kit is client-facing brand data and this is an ops switch.
- **Results are learned from the radar corpus.** Q57 says results come mainly from the radar corpus and our own posts only check predictions. So the results learner reads `patterns.rows()` (outlier = views / creator median), and our own posts only score predictions.
- **Features are the anatomy CORE dimensions** (`hook_type`, `angle_type`, `framework`, from `lib/anatomy.js`) plus `format`. The rank prompt labels each option with these, so taste (from picks) and results (from the corpus) use the same keys.
- **Memory injection goes through `teamChoices()`.** `lib/decisions.js teamChoices()` is already used by every writer prompt (`remix.js:211`, `adapt.js:93`, `production.js:1438`) under the "preferences, not rules" header. Memory appends its lines there only when memory is non-empty, so no prompt file changes.
- **Only the ranker prompt has competing versions.** The writer prompts stay locked by the snapshots, and prompt versions are about how options get ranked.
- **The report text is a template, not an LLM call.** The "what I learned today" card costs $0 and is deterministic, so it is testable.
- **Interim source of sets:** until the carousel port lands its 3-options flow, `remix.js` calls `predict.forSet` after it writes a set of variants, gated and fire-and-forget. The carousel port calls the same interface.

## Out of scope

- L3 autonomy (posting without a human).
- Promoting method lessons across brands (Q67 says staff review; there is no cross-brand job).
- Fine-tuning.
- Central model pricing and the per-brand cap. The spend port owns `PRICES` and `brands.monthly_cap_usd`. `budget.js` switches to that port once it lands.
- New metric pulls. The plan reuses `pullAllMetrics` and `tiktok_account_days`.

## File structure

| File | Responsibility |
|---|---|
| `engine/lib/learning/store.js` | Gate (`learningOn`, `setLearning`), snapshot and prompt-version and proposal table access |
| `engine/lib/learning/budget.js` | Monthly model spend against `ENGINE_MODEL_MONTHLY_USD` |
| `engine/lib/prompts/learning.js` | Rank prompt builder (not re-exported from `lib/claude.js`) |
| `engine/lib/learning/predict.js` | `forSet`: rank options, record `predict/rank` |
| `engine/lib/learning/outcomes.js` | Checkpoints, followers, abandoned picks |
| `engine/lib/learning/calibration.js` | `predict/score` events and the calibration summary |
| `engine/lib/learning/nightly.js` | The daily job's order of steps |
| `engine/lib/learning/report.js` | Template text of the "what I learned today" card |
| `engine/lib/learning/memory.js` | Examples, precedents, vetoes, the veto guard, `memoryLines()` |
| `engine/lib/learning/replay.js` | Weekly old-vs-new memory and champion-vs-challenger ranking |
| `engine/lib/learning/learners.js` | Taste and results lifts, plus disagreement |
| `engine/lib/learning/rubric.js` | Daily weights and `apply(features)` |
| `engine/lib/learning/lessons.js` | Lessons and precedent proposals |
| `engine/lib/learning/autonomy.js` | Gate numbers, level, `preselect`, `autoPick` |
| `engine/routes/learning.js` | `POST /learning/proposals/:id` |
| `engine/scripts/learning.js` | CLI: `on`, `off`, `run`, `replay`, `prompt add` |

## Waves and parallelism

| Wave | Tasks | Why |
|---|---|---|
| A | 1 | Tables, gate and ledger `REQUIRED`. Every later task needs them. |
| B | 2 | Prediction and budget. |
| C | 3 | Outcomes and calibration need `predict/rank`. |
| D | 4, then 5 | Nightly, then the Hub. Task 5 reads the report Task 4 writes. |
| E | 6, 9 in parallel | Memory and learners touch disjoint files. |
| F | 7, 10 in parallel | Replay needs memory. The rubric needs the learners. Their files are disjoint. |
| G | 8, 11 in parallel | Prompt versions need replay. Precedent proposals need the learners. Disjoint files, except that both add one call to `nightly.js`: run them one after the other there, or merge by hand. |
| H | 12 | The ladder needs calibration and proposals. |
| I | 13 | Sweep. |

**Shared-file watch inside this plan:**
- `lib/learning/nightly.js` is created in Task 4 and gains one step call in each of Tasks 6, 7, 8, 9, 10, 11 and 12.
- `lib/learning/report.js` gains one section per task in Tasks 7, 9, 11 and 12.
- `public/r16/spaces/hub.js` is touched in Task 5, and in Task 12 for the ladder line.
- `lib/learning/predict.js` is touched in Tasks 6 (memory and veto), 8 (champion prompt) and 10 (rubric).

These tasks run one after another in the waves above, so no two touch these files at the same time.

---

### Task 1: Tables, gate and ledger kinds

**Files:**
- Create: `engine/lib/learning/store.js`
- Modify: `engine/lib/db.js` (add three `CREATE TABLE IF NOT EXISTS` next to the ledger table)
- Modify: `engine/lib/brand.js` (`BRAND_TABLES` += `learning_snapshots`, `learning_proposals`, `learning_prompts`)
- Modify: `engine/lib/spaces.js` (`BY_SPACE.core` += the same three)
- Modify: `engine/lib/ledger.js` (`REQUIRED` += three entries)
- Test: `engine/test/learning-store.test.js`

**Interfaces:**
- Produces:
  - Tables:
    - `learning_snapshots(id, brand_id, day TEXT, memory TEXT DEFAULT '', items TEXT DEFAULT '{}', rubric TEXT DEFAULT '{}', taste TEXT DEFAULT '{}', results TEXT DEFAULT '{}', report TEXT DEFAULT '{}', replay TEXT DEFAULT '{}', created_at)`, with `UNIQUE(brand_id, day)`.
    - `learning_proposals(id, brand_id, kind TEXT, title TEXT DEFAULT '', body TEXT DEFAULT '', evidence TEXT DEFAULT '{}', ref TEXT DEFAULT '', status TEXT DEFAULT 'pending', decided_by, decided_at, dedupe_key TEXT, created_at)`, with `UNIQUE(brand_id, dedupe_key)`. `kind` is one of `precedent`, `prompt_swap` or `autonomy`.
    - `learning_prompts(id, brand_id, task TEXT DEFAULT 'rank', label TEXT DEFAULT '', text TEXT DEFAULT '', status TEXT DEFAULT 'challenger', created_at)`. `status` is one of `champion`, `challenger` or `retired`.
  - `store.js`:
    - `learningOn(): boolean`
    - `setLearning(on: boolean): void`
    - `snapshot(day?: string): object|null`, which returns the parsed row
    - `saveSnapshot(day: string, parts: object): void`, an upsert that merges the given keys
    - `snapshotOnOrBefore(day: string): object|null`
    - `addProposal({kind, title, body, evidence, ref, dedupeKey}): number|null`, which returns null when that dedupe key already exists
    - `proposals({status}): object[]`
    - `decideProposal(id, status, userId): object|null`
    - `prompts(task='rank'): object[]`
    - `addPrompt({task, label, text, status}): number`
    - `setPromptStatus(id, status): void`
    - `setting(key): string|null`
    - `setSetting(key, value): void`. These are direct `brand_settings` reads and writes with no global fallback.
    - `APPLY: {[kind]: (proposal, userId) => void}`, an empty registry that the route in Task 5 calls on approve. Tasks 8, 11 and 12 add `prompt_swap`, `precedent` and `autonomy`.
  - `ledger.js REQUIRED` additions: `'predict/rank': ['set','options','top']`, `'predict/score': ['checkpoint']`, `'outcome/checkpoint': ['hours','views']`.

- [ ] **Step 1: Write the failing tests** in `engine/test/learning-store.test.js`:
  - `learningOn defaults to false and setLearning flips it per brand`: with brand 1 and brand 2 seeded, setting `on` for brand 2 leaves `withBrand(1, learningOn)` false.
  - `learningOn ignores global settings fallback`: `settings.set('learning_mode','on')` (global) leaves brand 1 off.
  - `saveSnapshot merges parts and snapshotOnOrBefore finds the latest earlier day`.
  - `addProposal dedupes on key and decideProposal stamps status, decided_by, decided_at`.
  - `ledger REQUIRED rejects predict/rank without options`: `record({}, {kind:'predict', action:'rank', subject:{type:'set',id:'x'}, payload:{set:'x', top:'a'}})` returns null.
  - `gate off leaves liveData and teamChoices unchanged`: compare `liveData()` and `teamChoices()` output before and after the tables exist (deep-equal against a run with `learning_mode` absent).

- [ ] **Step 2: Run them and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-store.test.js`
  Expected: FAIL with `Cannot find module '../lib/learning/store.js'`

- [ ] **Step 3: Add the tables, the `BRAND_TABLES` and `BY_SPACE` lines, the `REQUIRED` entries and `store.js`**
  Every JSON column has a text default, so the isolation test's seeding works. `snapshotOnOrBefore` uses `day <= ? ORDER BY day DESC LIMIT 1`.

- [ ] **Step 4: Run the new tests and the scope tests and confirm they pass**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-store.test.js test/brand-scope.test.js test/brand-isolation.test.js test/ledger.test.js`
  Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add engine/lib/learning/store.js engine/lib/db.js engine/lib/brand.js engine/lib/spaces.js engine/lib/ledger.js engine/test/learning-store.test.js
git commit -m "learning: tables, per-brand gate, predict and checkpoint ledger kinds"
```

---

### Task 2: Rank prompt, budget and `predict.forSet`

**Files:**
- Create: `engine/lib/prompts/learning.js`, `engine/lib/learning/budget.js`, `engine/lib/learning/predict.js`
- Modify: `engine/test/prompts-snapshot.test.js` (add ONE case, `learning-rank`)
- Create: `engine/test/snapshots/prompts/learning-rank.txt` (generated)
- Modify: `engine/lib/remix.js` (one gated fire-and-forget call after a set of variants is saved)
- Test: `engine/test/learning-predict.test.js`

**Interfaces:**
- Consumes:
  - `store.learningOn()`
  - `ledger.record`, `ledger.events`
  - `ask({task, system, messages, ...})` from `lib/claude/client.js`
  - `brandCtx()`
  - `anatomy.DIMENSIONS` and `anatomy.CORE`
- Produces:
  - `prompts/learning.js`:
    - `rankPrompt({brand, options, memory='', rubricNote='', version=null}): {system: string, user: string}`. `options` is `[{key, what}]`. The output is JSON `{options:[{key, p, reason, features:{hook_type, angle_type, framework, format}}]}`, where `p` is in [0,1] and is the chance of beating the account's rolling 7-day median views, and `reason` is one sentence. When `version` is non-null, its `text` replaces the default instruction block. An empty `memory` adds nothing.
  - `budget.js`:
    - `spentThisMonth(now?): number`, the sum of `generations.cost_usd` across all brands this month, with a null-cost row counted at `NULL_COST_ESTIMATE = 0.002`
    - `cap(): number`, from `Number(process.env.ENGINE_MODEL_MONTHLY_USD || 25)`
    - `allow(estimate: number): boolean`, which is `spentThisMonth() + estimate <= cap()`
    - `RUN_CEILING = {nightly: 0.25, replay: 0.50, predict: 0.02}`
  - `predict.js`:
    - `forSet({set:{type, id}, options:[{key, what, piece?:{type,id}, exploration?:boolean}]}, {userId}={}): Promise<number|null>`. It returns the ledger id of the `predict/rank` event, or null when the gate is off, when a `decide/pick` already exists on the set, when the budget says no, or when the model fails.
    - `rankOptions(options, {memoryText='', rubric=null, promptVersion=null}): Promise<{ranked:[{key, rank, score, p, reason, features}], generationIds:string[]}>`. It is the pure ranking step, and replay reuses it.
    - `fingerprint(what: string): string`, a 12-hex sha1 of the lowercased text with whitespace collapsed.
  - The `predict/rank` event has subject `{type:set.type, id:set.id}` and dedupe `predict:<type>:<id>`. Payload `{set:'<type>:<id>', options:[{key, rank, score, p, reason, features, fingerprint, exploration, blocked:false, piece}], top:<key>, memory_version:'', rubric_version:'', prompt_version:'default', disagree:[]}`, with provenance `{model, generation_ids, memory:{kb_offered:false, precedent_ids:[]}}`.

- [ ] **Step 1: Write the failing tests** in `engine/test/learning-predict.test.js`, with `ask` stubbed through the client's test hook (`test/setup.js` already routes `ask` to a stub; return a fixed JSON):
  - `forSet records predict/rank with one reason per option and ranks by p`: options a, b, c with p 0.2, 0.7, 0.4 give `top === 'b'` and ranks `{b:1, c:2, a:3}`, and every option has a non-empty `reason`.
  - `forSet is a no-op when learning is off`: it returns null and writes no `predict` events.
  - `forSet refuses a set that already has a decide/pick`.
  - `forSet twice on one set writes one event` (dedupe).
  - `forSet skips when the budget is over the cap`: with `ENGINE_MODEL_MONTHLY_USD=0` it returns null and makes no `ask` call.
  - `option key matches decide/pick shown key`: the recorded `options[].key` equals the input keys exactly.
  - `rankOptions clamps p outside [0,1] and fills a missing reason with 'no reason given'`.

- [ ] **Step 2: Add the snapshot case** `learning-rank` to `prompts-snapshot.test.js`, calling `rankPrompt` with a fixed 3-option fixture and an empty memory. Generate it with `cd engine && UPDATE_SNAPSHOTS=1 node --test --import ./test/setup.js test/prompts-snapshot.test.js`, then `git status engine/test/snapshots` must show only `learning-rank.txt` as new; revert anything else. Commit only the new `.txt`.

- [ ] **Step 3: Run the tests and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-predict.test.js`
  Expected: FAIL with `Cannot find module '../lib/learning/predict.js'`

- [ ] **Step 4: Implement `prompts/learning.js`, `budget.js` and `predict.js`**
  - Brand facts in the prompt come only from `brandCtx()`.
  - The score is `p` for now. Task 10 adds the rubric to it.
  - `remix.js`: after the variant set is saved, `if (learningOn()) predict.forSet({...}).catch(() => {})`. The `set` is `{type:'remix', id}`, and the option key is the same one the existing `decide/pick` uses for `shown[].key`.

- [ ] **Step 5: Run the tests and confirm they pass, with snapshots unchanged**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-predict.test.js test/prompts-snapshot.test.js test/remix*.test.js`
  Expected: PASS. `git status engine/test/snapshots/prompts` shows only `learning-rank.txt` as new.

- [ ] **Step 6: Commit**
```bash
git add engine/lib/prompts/learning.js engine/lib/learning/budget.js engine/lib/learning/predict.js engine/lib/remix.js engine/test/prompts-snapshot.test.js engine/test/snapshots/prompts/learning-rank.txt engine/test/learning-predict.test.js
git commit -m "learning: rank prompt, model budget, predict.forSet records predicted rank, score and reason"
```

---

### Task 3: Checkpoints, scoring and calibration

**Files:**
- Create: `engine/lib/learning/outcomes.js`, `engine/lib/learning/calibration.js`
- Test: `engine/test/learning-calibration.test.js`

**Interfaces:**
- Consumes:
  - `metric_snapshots` (`production_id`, `views`, `likes`, `comments`, `shares`, `saves`, `taken_at`)
  - the `outcome/posted` events (subject `production:<id>`)
  - `manual_posts.posted_at`
  - `tiktok_account_days(followers, followers_gained)`
  - `patterns.median`
- Produces:
  - `outcomes.js`:
    - `CHECKPOINT_HOURS = [24, 48, 168]`
    - `MIN_POSTS = 5`
    - `WINDOW = 20`
    - `checkpoints(now): number`, which returns the count of new `outcome/checkpoint` events. Each event has subject `production:<id>`, dedupe `checkpoint:production:<id>:<h>` and payload `{hours, views, likes, comments, shares, saves, share_rate, like_rate, comment_rate, median_views, ratio}`. It uses the snapshot closest to `posted_at + h` within ±12 hours, and is skipped if none exists. `median_views` is the median of the same checkpoint over the brand's previous `WINDOW` posts. It is null below `MIN_POSTS`, and then `ratio` is null too.
    - `followers(now): number`. These are `outcome/followers` events with dedupe `followers:<day>` and payload `{day, followers, gained}`.
    - `abandoned(now): number`. These are `ignore/abandoned` events for each `decide/pick` with no `outcome/posted` on its chosen piece after 3 days, with dedupe `abandoned:<pick id>`.
  - `calibration.js`:
    - `score(now): number`. It writes `predict/score` events with parent set to the `predict/rank` id:
      - `checkpoint:'pick'`, payload `{top_match, chosen_rank, chosen}`, written once a `decide/pick` exists on the set
      - `checkpoint:'48h'|'7d'`, payload `{chosen, predicted_p, ratio, beat_median, brier}`, written once the chosen piece's `outcome/checkpoint` at 48 or 168 hours has a non-null ratio
      - dedupe `score:<predict id>:<checkpoint>`
    - `calibration({days=30, checkpoint='7d'}): {n, brier, buckets:[{lo, hi, n, predicted, observed}], topMatch:{n, rate}}`, with five buckets of width 0.2.

- [ ] **Step 1: Write the failing tests**:
  - `checkpoint picks the snapshot nearest posted_at+48h within 12h`: snapshots at +40h, +47h and +60h give `views` from +47h.
  - `median null below 5 posts`: with 4 prior posts, `median_views === null` and `ratio === null`, and calibration does not score them.
  - `ratio uses the median of the previous 20 posts at the same checkpoint`.
  - `score pick writes top_match true when chosen equals top`, and false otherwise, with the correct `chosen_rank`.
  - `score 7d brier`: predicted_p 0.8 with beat_median true gives brier 0.04.
  - `calibration buckets and topMatch rate over the window`.
  - `abandoned after 3 days without a post, once`.
  - `checkpoints idempotent across two runs`.

- [ ] **Step 2: Run them and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-calibration.test.js`
  Expected: FAIL with `Cannot find module`

- [ ] **Step 3: Implement both modules.** The chosen piece is found through the pick's `chosen` key, mapped to `predict/rank options[].piece`.

- [ ] **Step 4: Run the tests and confirm they pass**
  Run: same command. Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add engine/lib/learning/outcomes.js engine/lib/learning/calibration.js engine/test/learning-calibration.test.js
git commit -m "learning: 24h/48h/7d checkpoints vs rolling median, prediction scoring, calibration log"
```

---

### Task 4: Nightly job, report and CLI

**Files:**
- Create: `engine/lib/learning/nightly.js`, `engine/lib/learning/report.js`, `engine/scripts/learning.js`
- Modify: `engine/lib/scheduler.js` (`brandWork`: one gated call after the metrics block)
- Modify: `engine/package.json` (script `"learning": "node scripts/learning.js"`)
- Test: `engine/test/learning-nightly.test.js`

**Interfaces:**
- Consumes: Tasks 1-3, plus `pullAllMetrics` (`scheduler.js:35`).
- Produces:
  - `nightly.js`:
    - `run(now, {force=false, deps={}}={}): Promise<{day, steps:{[name]:'ok'|'skipped'|string}, report}>`. Steps, in order:
      1. `metrics`: call `deps.pullAllMetrics` when the last pull is over 6 hours old
      2. `outcomes`: checkpoints, followers and abandoned
      3. `score`
      4. `learn` (an empty slot; Tasks 6, 9, 10 and 11 add calls here)
      5. `ladder` (an empty slot, Task 12)
      6. `replay`, Mondays only (an empty slot, Task 7)
      7. `report`
    - Each step runs in its own try/catch, and its error message goes into `steps[name]`.
    - It sets `setting('last_learning_day') = day` only when no step failed.
    - `due(now): boolean`. True when learning is on, the hour in the brand timezone is 03 or later, and `last_learning_day` is not today.
  - `report.js`:
    - `build({day, calibration, outcomes, extra={}}): {title:'What I learned today', lines:string[], numbers:{...}}`. Plain template sentences:
      - "N posts reached 48h; M beat the median."
      - "Top pick matched your pick X of Y times this fortnight."
      - "Calibration: predictions said P%, Q% happened."
      - "Not enough posts to judge yet." (below `MIN_POSTS`)
    - It is saved with `saveSnapshot(day, {report})`.
  - `scheduler.js brandWork`: `if (nightly.due(now)) await nightly.run(now, {deps})`, with a log line `log(slug, 'learning', ...)`.
  - CLI:
    - `node scripts/learning.js on|off --brand <slug>`
    - `node scripts/learning.js run --brand <slug> [--force]`
    - `node scripts/learning.js status --brand <slug>`

- [ ] **Step 1: Write the failing tests**:
  - `tick runs nightly once per day for a brand with learning on`: two `sch.tick(t0, deps)` calls on the same day give one report snapshot, following the `test/scheduler-tiktok.test.js` pattern.
  - `tick never runs nightly for brand 1 with learning off`: no `learning_snapshots` rows, and no `predict` or `outcome/checkpoint` events.
  - `nightly retries after failure and does not duplicate`: make `score` throw once. `last_learning_day` stays unset, and the second run completes with the same count of `outcome/checkpoint` events.
  - `nightly skips the metrics pull when the last pull is fresh`.
  - `report says not enough posts below 5`.
  - `report numbers match calibration()`.

- [ ] **Step 2: Run them and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-nightly.test.js`
  Expected: FAIL

- [ ] **Step 3: Implement the job, the report, the `brandWork` hook and the CLI.** The CLI resolves the brand by slug and wraps the call in `withBrand`.

- [ ] **Step 4: Run the tests and confirm they pass**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-nightly.test.js test/scheduler*.test.js`
  Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add engine/lib/learning/nightly.js engine/lib/learning/report.js engine/scripts/learning.js engine/lib/scheduler.js engine/package.json engine/test/learning-nightly.test.js
git commit -m "learning: nightly job in brandWork, what-I-learned-today report, learning CLI"
```

---

### Task 5: Hub card, proposals route

**Files:**
- Modify: `engine/lib/r16-data.js` (`liveData`: `...(learningOn() ? {learning: learningData()} : {})`)
- Create: `engine/lib/learning/hub.js` (`learningData()` only)
- Modify: `engine/public/r16/spaces/hub.js` (conditional blocks `learned` and `yes`, and a conditional `Learn` tab and section)
- Create: `engine/routes/learning.js`
- Modify: `engine/server.js` (import and `app.use(learningRoutes)`)
- Test: `engine/test/learning-hub.test.js`

**Interfaces:**
- Consumes:
  - `store.snapshot`, `store.proposals`, `store.decideProposal`
  - `calibration.calibration`
  - `requireUser`, `requireAdmin` (`lib/auth.js:263`)
  - `ledger.record`
- Produces:
  - `learningData(): {report, replay, ladder, proposals:[{id, kind, title, body, evidence}], calibration:{n, brier, topMatch}}`. It is staff-safe: no prompt text and no cost, per the multibrand brief's rule that API responses strip cost and prompt text. The `prompt_swap` body names labels only.
  - `POST /learning/proposals/:id` with body `{decision:'approve'|'reject'}`:
    - `requireUser`, then `requireAdmin`.
    - 404 when the id is unknown for this brand. 409 when the proposal is already decided.
    - It records ledger `decide/keep` or `decide/veto` on subject `learning_proposal:<id>`.
    - It calls the kind's apply hook from the registry `store.APPLY[kind]`. The registry is empty in this task. Tasks 8, 11 and 12 register `prompt_swap`, `precedent` and `autonomy`.
    - It returns `{ok:true, proposal}`.
  - Hub client: block `learned` uses `T.insight` for the report lines plus one line each for calibration, replay and the ladder. Block `yes` uses `T.deck` of pending proposals, with Approve and Reject buttons that post to the route. Both are pushed only when `D.learning` is present. The copy says "your pick".

- [ ] **Step 1: Write the failing tests**:
  - `liveData has no learning key when learning is off` (brand 1).
  - `liveData has learning with the latest report when on`.
  - `learning payload has no cost or prompt text`: `JSON.stringify(learningData())` contains no `cost_usd` and no `learning_prompts.text` content.
  - `POST /learning/proposals/:id needs admin`: an editor gets 403.
  - `POST approve records decide/keep and is 409 the second time`.
  - `POST on another brand's proposal id is 404`.
  - Run `test/r16-client-parity.test.js` and `test/design-system.test.js` unchanged. They must stay green, because the parity fixture has no `learning`.

- [ ] **Step 2: Run them and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-hub.test.js`
  Expected: FAIL

- [ ] **Step 3: Implement the changes.** In `hub.js`, wrap the blocks, the tab and the section in `if (D.learning)` so the block list, tabs and sections are identical when it is absent. Use only existing `T.*` helpers and r16 tokens.

- [ ] **Step 4: Run the tests and confirm they pass**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-hub.test.js test/r16-client-parity.test.js test/design-system.test.js test/leftover.test.js`
  Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add engine/lib/r16-data.js engine/lib/learning/hub.js engine/public/r16/spaces/hub.js engine/routes/learning.js engine/server.js engine/test/learning-hub.test.js
git commit -m "learning: Hub what-I-learned card and proposals waiting for a yes"
```

---

### Task 6: Memory, veto guard and injection

**Files:**
- Create: `engine/lib/learning/memory.js`
- Modify: `engine/lib/decisions.js` (`teamChoices`: append `memoryLines()` only when non-empty)
- Modify: `engine/lib/learning/predict.js` (pass memory, apply the veto guard, fill provenance)
- Modify: `engine/lib/learning/nightly.js` (the `learn` step saves the memory snapshot)
- Test: `engine/test/learning-memory.test.js`

**Interfaces:**
- Consumes:
  - the ledger `decide/pick` events (`chosen`, `shown`, `rating`, and the why in `say/*`)
  - `change/*` events (before and after)
  - `decide/veto` events
  - `precedents.entries()` with strength `strong` or `experiment`, and `precedents.evidenceFor`
- Produces:
  - `MEMORY_MAX = 1500` characters, `EXAMPLES = 4`, `EDITS = 3`.
  - `build({asOf=now, excludeSets=[]}={}): {text, items:{examples, edits, precedents:[{id, kind, value, n}], vetoes:[{fingerprint, what, times}]}, version}`. `version` is a 12-hex sha1 of `text`. `text` is `''` when there are no items or learning is off. Each precedent line is cited as a preference with its evidence: `"Preference (from N picks): ..."`.
  - `memoryLines(): string[]`. It returns the lines to append under the existing "preferences, not rules" header. It is `[]` when the gate is off or memory is empty.
  - `vetoGuard(options): options`:
    - It counts earlier proposals of each `fingerprint` after its first `decide/veto`, across all `predict/rank` options, exploration included.
    - The first re-proposal is allowed and marked `{reproposed:true}`.
    - From the second re-proposal on, the option is marked `{blocked:true}`.
    - `rankOptions` places blocked options last, and `top` is never a blocked option. If every option is blocked, `forSet` returns null and records nothing.
  - `predict/rank` gains `memory_version` and `provenance.memory.precedent_ids`.

- [ ] **Step 1: Write the failing tests**:
  - `memory empty when gate off`: with learning off on brand 1, `teamChoices()` output is byte-equal to before the change, and `build().text === ''`.
  - `memory empty when no learned items` (gate on, empty ledger).
  - `memory includes last picks with their why and last edits, capped at MEMORY_MAX`.
  - `precedents cited as preferences with evidence counts and ids land in provenance`.
  - `excludeSets drops that set's pick`, which replay needs.
  - `third proposal of vetoed fingerprint is blocked`: veto once, re-propose once (allowed and marked reproposed), propose again (blocked, ranked last, never top).
  - `exploration counts as the one re-proposal`.
  - `memory is brand-local`: brand 2's memory has none of brand 1's picks.

- [ ] **Step 2: Run them and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-memory.test.js`
  Expected: FAIL

- [ ] **Step 3: Implement the changes.** In `decisions.js teamChoices`, add the lines only after the existing lines are built, and only `if (lines.length)`. The `MAX_CHARS` budget applies to the existing lines first.

- [ ] **Step 4: Run the tests and confirm they pass, with snapshots unchanged**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-memory.test.js test/prompts-snapshot.test.js test/decisions*.test.js`
  Expected: PASS, with zero snapshot diffs.

- [ ] **Step 5: Commit**
```bash
git add engine/lib/learning/memory.js engine/lib/decisions.js engine/lib/learning/predict.js engine/lib/learning/nightly.js engine/test/learning-memory.test.js
git commit -m "learning: memory of past picks, edits and precedents, a no stays a no"
```

---

### Task 7: Weekly replay test

**Files:**
- Create: `engine/lib/learning/replay.js`
- Modify: `engine/lib/learning/nightly.js` (the `replay` step on Mondays), `engine/lib/learning/report.js` (the replay line)
- Modify: `engine/scripts/learning.js` (`replay` subcommand)
- Test: `engine/test/learning-replay.test.js`

**Interfaces:**
- Consumes:
  - `predict.rankOptions`
  - `memory.build({asOf, excludeSets})`
  - `store.snapshotOnOrBefore`
  - `budget.allow` with `RUN_CEILING.replay`
- Produces:
  - `MIN_SETS = 3`.
  - `run(now): Promise<{status:'learning'|'not_learning'|'too_few'|'no_baseline'|'skipped_budget', n, oldMean, newMean, sets:[{set, chosen, oldRank, newRank}]}>`:
    - Sets are last week's sets that have both a `predict/rank` and a `decide/pick`.
    - Old memory is the `memory` text of `snapshotOnOrBefore(day - 7)`.
    - New memory is `build({excludeSets:[thisSet]}).text`.
    - The chosen option's mean rank is compared. `newMean < oldMean` is `learning`, otherwise `not_learning`.
    - Fewer than `MIN_SETS` sets gives `too_few`. No snapshot 7 or more days old gives `no_baseline`.
    - The result is saved with `saveSnapshot(day, {replay})`.
  - Report lines:
    - `learning`: "Replay: the new memory ranked your pick higher (avg rank X → Y)."
    - `not_learning`: "Replay: Vetto is not learning: the new memory did not rank your pick higher (X → Y)."
    - `too_few`: "Replay: not enough sets to tell yet."
    - `no_baseline`: "Replay starts next week."

- [ ] **Step 1: Write the failing tests**, with `rankOptions` stubbed to rank by whether the memory text contains a marker:
  - `replay says learning when new memory ranks the pick higher`.
  - `replay says Vetto is not learning when equal or worse`: equal means not learning.
  - `replay excludes the set's own pick from new memory`, checked by spying on the `excludeSets` argument.
  - `replay too_few under 3 sets` and `no_baseline without a 7-day-old snapshot`.
  - `replay runs only on Monday from nightly` and `stops at the run ceiling`.

- [ ] **Step 2: Run them and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-replay.test.js`
  Expected: FAIL

- [ ] **Step 3: Implement the replay.**

- [ ] **Step 4: Run the tests and confirm they pass**
  Run: same command plus `test/learning-nightly.test.js`. Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add engine/lib/learning/replay.js engine/lib/learning/nightly.js engine/lib/learning/report.js engine/scripts/learning.js engine/test/learning-replay.test.js
git commit -m "learning: weekly replay, old vs new memory on last week's sets"
```

---

### Task 8: Competing prompt versions and swap proposals

**Files:**
- Modify: `engine/lib/learning/replay.js` (champion vs challenger), `engine/lib/learning/predict.js` (use the champion), `engine/lib/learning/store.js` (`APPLY.prompt_swap`)
- Modify: `engine/scripts/learning.js` (`prompt add --label <l> --file <path>`, `prompt list`)
- Test: `engine/test/learning-prompts.test.js`

**Interfaces:**
- Consumes: `store.prompts`, `store.addPrompt`, `store.setPromptStatus`, `store.addProposal`, `rankPrompt({version})`.
- Produces:
  - `predict.rankOptions` uses the `champion` row for task `rank` when one exists, and the built-in default otherwise. `prompt_version` is the label, or `'default'`.
  - `replay.run` also ranks every set with the challenger and records `{challenger:{label, mean, wins:boolean}}`.
  - A challenger that wins 2 weeks in a row gives `addProposal({kind:'prompt_swap', title:'Try ranking prompt "<label>"', evidence:{weeks, means}, ref:String(challengerId), dedupeKey:'prompt_swap:<id>'})`. It never swaps by itself.
  - `APPLY.prompt_swap(proposal)`: the challenger becomes `champion` and the old champion becomes `retired`, in one `tx`.

- [ ] **Step 1: Write the failing tests**:
  - `rankOptions uses champion text when present`.
  - `challenger winning two consecutive weeks creates one prompt_swap proposal; one week does not`.
  - `approving prompt_swap promotes challenger and retires champion`, through the Task 5 route.
  - `rejecting leaves versions unchanged`.
  - `prompt versions are brand-local`.

- [ ] **Step 2: Run them and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-prompts.test.js`
  Expected: FAIL

- [ ] **Step 3: Implement the changes.** Store "consecutive weeks" as `challenger_wins` in the replay snapshot, and read it from the previous Monday's snapshot.

- [ ] **Step 4: Run the tests and confirm they pass**
  Run: same command plus `test/learning-replay.test.js test/learning-hub.test.js`. Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add engine/lib/learning/replay.js engine/lib/learning/predict.js engine/lib/learning/store.js engine/scripts/learning.js engine/test/learning-prompts.test.js
git commit -m "learning: competing ranking prompt versions, swap only on a yes"
```

---

### Task 9: Two learners and disagreement

**Files:**
- Create: `engine/lib/learning/learners.js`
- Modify: `engine/lib/learning/nightly.js` (`learn` step: save `taste` and `results`), `engine/lib/learning/report.js` (disagreement lines), `engine/lib/learning/predict.js` (`disagree` on the event)
- Test: `engine/test/learning-learners.test.js`

**Interfaces:**
- Consumes:
  - the `decide/pick` events joined to `predict/rank options[].features` on the same set
  - `patterns.rows()` (`outlier`, `views`, `age`, and the anatomy labels)
  - `patterns.median`
  - `anatomy.CORE`
- Produces:
  - `MIN_N = 5`, `MIN_LIFT = 0.2`.
  - `taste({days=90}): {[dim]: {[value]: {n, shown, picked, lift}}}`. `lift = ln(((picked+1)/(shown+2)) / ((P+1)/(S+2)))`, where P and S are the totals over all options. `n = shown`.
  - `results(): {[dim]: {[value]: {n, lift}}}`. `lift = ln(median(outlier | value) / median(outlier))`, using rows with age ≥ 7 days only.
  - `disagreements(taste, results): [{dim, value, taste:lift, results:lift, n:{taste, results}}]`. A pair counts when both n ≥ `MIN_N`, both |lift| ≥ `MIN_LIFT`, and the signs are opposite.
  - Report line, for each disagreement (at most 3): "Your picks favour <value> (<dim>), but results say it underperforms." The reverse case gets the mirrored sentence.
  - `predict/rank payload.disagree` lists the disagreements touching that option's features.

- [ ] **Step 1: Write the failing tests**:
  - `taste lift positive for a value picked more than shown share`, using exact numbers from a fixture of 10 sets.
  - `results lift from radar corpus ignores rows younger than 7 days`.
  - `disagreement needs n>=5 on both sides and opposite signs`, including a case with n=4 that gives none.
  - `report names the disagreement`.
  - `learners are brand-local`, with brand 2 seeded with its own radar rows.

- [ ] **Step 2: Run them and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-learners.test.js`
  Expected: FAIL

- [ ] **Step 3: Implement the learners.**

- [ ] **Step 4: Run the tests and confirm they pass**
  Run: same command. Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add engine/lib/learning/learners.js engine/lib/learning/nightly.js engine/lib/learning/report.js engine/lib/learning/predict.js engine/test/learning-learners.test.js
git commit -m "learning: separate taste and results learners, flag where they disagree"
```

---

### Task 10: Per-brand scoring rubric

**Files:**
- Create: `engine/lib/learning/rubric.js`
- Modify: `engine/lib/learning/nightly.js` (`learn` step: save `rubric`), `engine/lib/learning/predict.js` (apply the rubric)
- Test: `engine/test/learning-rubric.test.js`

**Interfaces:**
- Consumes: `learners.results()`, plus a share and like rate term from our own `outcome/checkpoint` 168h events (Q64 order: views first, then rates).
- Produces:
  - `SHRINK = 10`, `CLIP = 1`, `ALPHA = 0.5`.
  - `weights(): {version, w:{[dim]:{[value]:number}}}`. `w = clip(lift * n/(n+SHRINK), ±CLIP)`. `version` is a 12-hex sha1 of the JSON.
  - `current(): {version, w}`. It returns today's snapshot rubric, or identity `{version:'', w:{}}`.
  - `apply(features, rubric): number`, the sum of `w[dim][features[dim]]`.
  - In `predict.rankOptions`, `score = sigmoid(logit(p) + ALPHA * apply(features))`, with `p` clamped to [0.01, 0.99]. `rubric_version` is recorded.

- [ ] **Step 1: Write the failing tests**:
  - `weights shrink small samples`: n=2 with lift 1.0 gives 0.1667.
  - `weights clip at ±1`.
  - `identity rubric leaves score equal to p`.
  - `rubric reorders two options with equal p`.
  - `rubric updates daily without a proposal`: the nightly job writes a new version and no `learning_proposals` row.

- [ ] **Step 2: Run them and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-rubric.test.js`
  Expected: FAIL

- [ ] **Step 3: Implement the rubric.**

- [ ] **Step 4: Run the tests and confirm they pass**
  Run: same command plus `test/learning-predict.test.js`. Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add engine/lib/learning/rubric.js engine/lib/learning/nightly.js engine/lib/learning/predict.js engine/test/learning-rubric.test.js
git commit -m "learning: per-brand scoring rubric updated daily from results"
```

---

### Task 11: Lessons and precedent proposals

**Files:**
- Create: `engine/lib/learning/lessons.js`
- Modify: `engine/lib/learning/nightly.js` (`learn` step), `engine/lib/learning/report.js` (lesson lines), `engine/lib/learning/store.js` (`APPLY.precedent`)
- Test: `engine/test/learning-lessons.test.js`

**Interfaces:**
- Consumes:
  - `learners.taste`, `learners.results`
  - `calibration` (the 7d beats)
  - `precedents.propose({kind, value, description, source:'result'})`, `precedents.setStrength(id, 'strong', userId)`
  - `store.addProposal`, `store.proposals`
- Produces:
  - `PRECEDENT_LIFT = 0.3`.
  - `lessons(): [{dim, value, taste, results, n, sentence}]`. A lesson is a (dim, value) pair where taste and results agree in sign, both n ≥ `MIN_N`, and both |lift| ≥ `PRECEDENT_LIFT`.
  - `proposePrecedents(): number`. For each lesson it calls `addProposal({kind:'precedent', title, body:sentence, evidence:{taste, results, n}, ref:'<dim>:<value>', dedupeKey:'precedent:<dim>:<value>'})`. After a rejection it may propose once more, with dedupe key `precedent:<dim>:<value>:2`, and never again.
  - `APPLY.precedent(proposal)` calls `precedents.propose` and then `setStrength(id, 'strong', decided_by)`.
  - Report lines: at most 3 lessons, then "N precedents are waiting for your yes."

- [ ] **Step 1: Write the failing tests**:
  - `lesson only when taste and results agree past threshold`.
  - `proposal waits; nothing becomes strong until approved`.
  - `approve makes a strong precedent cited in memory`, together with Task 6 `build().items.precedents`.
  - `rejected precedent re-proposed once, then never`.
  - `precedent proposals are brand-local`.

- [ ] **Step 2: Run them and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-lessons.test.js`
  Expected: FAIL

- [ ] **Step 3: Implement the lessons module.** `kind` for `precedents.propose` is the anatomy dimension name, and `value` is the label.

- [ ] **Step 4: Run the tests and confirm they pass**
  Run: same command plus `test/precedents*.test.js test/learning-hub.test.js`. Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add engine/lib/learning/lessons.js engine/lib/learning/nightly.js engine/lib/learning/report.js engine/lib/learning/store.js engine/test/learning-lessons.test.js
git commit -m "learning: lessons where taste and results agree become precedent proposals"
```

---

### Task 12: Autonomy ladder L0-L2

**Files:**
- Create: `engine/lib/learning/autonomy.js`
- Modify: `engine/lib/learning/nightly.js` (`ladder` step), `engine/lib/learning/report.js` (the ladder line), `engine/lib/learning/store.js` (`APPLY.autonomy`), `engine/public/r16/spaces/hub.js` (the ladder line inside the `learned` block only)
- Test: `engine/test/learning-autonomy.test.js`

**Interfaces:**
- Consumes:
  - `calibration.score` (`predict/score` checkpoint `pick`)
  - the ledger `change/*` and `outcome/posted` events (`caption_changed`)
  - `store.setting`, `store.setSetting`, `store.addProposal`
- Produces:
  - `WINDOW_DAYS = 14`, `TOP_MATCH = 0.70`, `UNCHANGED = 0.50`, `MIN_SETS = 10`, `LEVELS = ['L0','L1','L2']`.
  - `gate(now): {sets, topMatch, drafts, unchanged, passes:boolean, reason}`:
    - `topMatch` is the share of `pick` scores with `top_match` over 14 days.
    - `unchanged` is the share of picked pieces that were sent or posted with no `change/*` event after the pick and `caption_changed !== true`.
    - `passes` means `sets >= MIN_SETS && topMatch >= 0.70 && unchanged >= 0.50`.
  - `level(): 'L0'|'L1'|'L2'` reads `setting('autonomy_level')` and defaults to `L0`.
  - `step(now)`. When the gate passes and the level is below L2, it calls `addProposal({kind:'autonomy', title:'Move to <next>', evidence:gate, dedupeKey:'autonomy:<next>:<iso week>'})`. When the gate fails and the level is above L0, it drops one level and records `decide/change` on subject `autonomy:level` with `vetto:true`, plus a report line.
  - `APPLY.autonomy(proposal)` sets the level to the proposed one.
  - `preselect(set): string|null` (L1+). It returns the `top` key of the set's `predict/rank`. The UI shows it pre-selected, and the person still confirms.
  - `autoPick(set, {send}): Promise<{picked, sent}|null>` (L2 only):
    - It records `decide/pick` with `vetto:true` and payload `{chosen:top, shown, losers, autonomy:'L2'}`.
    - It calls the injected `send(piece)`, which belongs to the publishing port and only creates inbox drafts.
    - It returns null below L2 or when the top option is blocked.

- [ ] **Step 1: Write the failing tests**:
  - `gate passes at exactly 70% top match and 50% unchanged with 10 sets` (boundary).
  - `gate fails with 9 sets`.
  - `a caption edit after the pick counts as changed`.
  - `passing gate creates a level-up proposal, not a level change`.
  - `failing gate drops one level and records it`.
  - `autoPick does nothing below L2`, and `at L2 records a vetto pick and calls send once`. In both cases the injected `send` is a spy, and there is no TikTok call.
  - `preselect returns predicted top at L1, null at L0`.

- [ ] **Step 2: Run them and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/learning-autonomy.test.js`
  Expected: FAIL

- [ ] **Step 3: Implement the ladder.**

- [ ] **Step 4: Run the tests and confirm they pass**
  Run: same command plus `test/learning-hub.test.js test/r16-client-parity.test.js`. Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add engine/lib/learning/autonomy.js engine/lib/learning/nightly.js engine/lib/learning/report.js engine/lib/learning/store.js engine/public/r16/spaces/hub.js engine/test/learning-autonomy.test.js
git commit -m "learning: autonomy ladder L0-L2 computed from the ledger, level-up on a yes"
```

---

### Task 13: Isolation sweep, full suite, PR notes

**Files:**
- Test: `engine/test/learning-isolation.test.js`
- Create: `docs/superpowers/plans/2026-11-19-learning-jobs-pr-notes.md`

- [ ] **Step 1: Write `learning isolation across two brands`.**
  - Seed brands 1 and 2 with picks, posts, metrics and radar rows, and turn learning on for brand 2 only.
  - Run `sch.tick`.
  - Assert:
    - brand 1 has no learning rows and no `predict` events
    - brand 2's memory, learners, rubric, proposals and `liveData().learning` contain no brand 1 ids or text
    - `POST /learning/proposals/:id` with a brand 1 session on a brand 2 id returns 404

- [ ] **Step 2: Run the full suite**
  Run: `cd engine && node --test --import ./test/setup.js 'test/*.test.js'`
  Expected: PASS. In particular `leftover`, `brand-scope`, `brand-isolation`, `prompts-snapshot`, `r16-client-parity` and `design-system` must pass.

- [ ] **Step 3: Confirm the snapshots are unchanged**
  Run: `git diff --stat origin/claude/learning-ledger -- engine/test/snapshots/prompts`
  Expected: only `learning-rank.txt` added.

- [ ] **Step 4: Write the PR notes** in the style of `2026-11-18-pr2b-pr-notes.md`. Cover:
  - what is gated
  - how to turn learning on for a brand
  - the env `ENGINE_MODEL_MONTHLY_USD`
  - the decisions below and their defaults
  - what was not verified (live model calls, real metric data)

- [ ] **Step 5: Commit**
```bash
git add engine/test/learning-isolation.test.js docs/superpowers/plans/2026-11-19-learning-jobs-pr-notes.md
git commit -m "learning: isolation sweep and PR notes"
```

---

## Shared files

This plan touches these files outside its own new files. The controller should sequence them against the radar, carousel and judge, publishing and PR3 market plans.

| File | Tasks | Change |
|---|---|---|
| `engine/lib/ledger.js` | 1 | `REQUIRED` += `predict/rank`, `predict/score`, `outcome/checkpoint` |
| `engine/lib/db.js` | 1 | three `CREATE TABLE IF NOT EXISTS` |
| `engine/lib/brand.js` | 1 | `BRAND_TABLES` += 3 names |
| `engine/lib/spaces.js` | 1 | `BY_SPACE.core` += 3 names |
| `engine/lib/remix.js` | 2 | one gated `predict.forSet` call after a variant set is saved |
| `engine/test/prompts-snapshot.test.js` | 2 | one new case |
| `engine/test/snapshots/prompts/learning-rank.txt` | 2 | new file |
| `engine/lib/scheduler.js` | 4 | `brandWork`: one gated `nightly.run` call |
| `engine/package.json` | 4 | `learning` script |
| `engine/lib/r16-data.js` | 5 | conditional `learning` spread in `liveData` |
| `engine/public/r16/spaces/hub.js` | 5, 12 | conditional `learned` and `yes` blocks, plus a `Learn` tab and section |
| `engine/server.js` | 5 | import and register `routes/learning.js` |
| `engine/lib/decisions.js` | 6 | `teamChoices` appends `memoryLines()` when non-empty |

Cross-plan interfaces:
- The **carousel and judge port** calls `predict.forSet({set, options})` when it creates a 3-option set, with each option's `key` equal to the `shown[].key` its `decide/pick` will use. It marks the new-angle option with `exploration:true` (Q62). It shows `autonomy.preselect(set)` at L1.
- The **publishing port** supplies `send(piece)` (inbox draft only) for `autonomy.autoPick`, and keeps writing `outcome/posted` with `caption_changed`.
- The **spend port**: `budget.js` reads `generations.cost_usd`. Once that port prices `anthropic/claude-haiku-5.5` and adds the per-brand cap, `budget.allow` should call it instead.
- The **radar port**: the results learner reads `patterns.rows()`. If the port changes that shape (`outlier`, `age`, the anatomy labels), Task 9 follows it.
- The **PR3 market plan** may touch `liveData` or `hub.js`. Both changes here are additive conditional spreads and blocks.

## Decisions for the product owner

1. **How learning is turned on.** Options: a per-brand `brand_settings` flag set by staff, or a kit capability. **Default:** a staff-only flag (`scripts/learning.js on`). Brand 1 starts off, so its prompts stay frozen. Turning it on for brand 1 changes its writer prompts through `teamChoices`, which breaks the snapshot rule, so brand 1 stays off until the snapshots are re-baselined on purpose.
2. **Model cap and unpriced calls.** **Default:** `ENGINE_MODEL_MONTHLY_USD=25` across all brands, with an unpriced call counted at $0.002. Learning calls stop at the cap, and production calls are not blocked by this module.
3. **Thresholds.** **Default:** 5 posts before scoring, 5 samples before a lift counts, a 0.2 lift for disagreement, a 0.3 lift for a precedent proposal, 3 sets for a replay verdict, and 10 sets for the ladder gate.
4. **Auto-drop of autonomy.** **Default:** when the 14-day gate fails, drop one level without asking and say so on the card. Moving up always waits for a yes.
5. **How "the same thing" is matched for a veto.** **Default:** an exact fingerprint of the normalised option text. Near-duplicates (rephrased) are not caught. A semantic match would cost an LLM call per option.
6. **Replay leakage.** Precedents approved during the week are in the new memory. **Default:** keep them. They are part of what was learned, and leave-one-out excludes only the set's own pick.
7. **Scope of prompt versions.** **Default:** only the ranking prompt has competing versions. The writer prompts stay locked by the snapshot test.
8. **Interim sets.** Until the 3-options flow exists, remix variant sets feed predictions. **Default:** yes, so calibration can start collecting data now.
9. **What counts as "good" for calibration.** **Default:** beating the rolling median of 7-day views (Q64's first measure). The rates and follower change go into the rubric, not into the hit or miss.

## Risks

- **The carousel port's 3-option flow is unknown.** Its option keys and its `decide/pick` shape must match `forSet`. If they differ, picks and predictions will not join, and nothing is scored.
- **`anthropic/claude-haiku-5.5` is not in `PRICES`.** Its `cost_usd` is null, so the budget relies on the estimate until the spend port prices it.
- **Model nondeterminism.** Replay can flip between runs on small samples. Mitigations: `MIN_SETS`, temperature 0 in `ask`, and "equal counts as not learning".
- **Parity and snapshot tests are strict.** Any unconditional Hub block or prompt change breaks them, and the gate is the only protection.
- **The leftover test** rejects person names in copy. Every card sentence says "your pick".
- **Small accounts.** At 3 options a day for 6 weeks, the 14-day gate has at most about 14 sets. One bad week drops a level.
