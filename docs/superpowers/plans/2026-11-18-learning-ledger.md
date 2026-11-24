# Learning ledger and pick/edit capture: implementation plan

Date: 2026-11-18. Target repo: vetto (`ViralManager`), engine at `engine/`. Line numbers are from origin/main `2ca1686` (read in worktree `.claude/worktrees/pr2a`). Before you start, check them again with `grep -n`, because the brand-context and prompts work may move them.

Reel Mill is only a reference. Its `decisions` table (`worker/lib/db.ts` ~140-215, `migrations/0001_init.sql:92`) records shown order, pick, shadow pick and before/after edits. Its `events` table is append-only (D62). D52 and D103 set one tool-independent format. This plan ports those ideas. It does not port the code.

## Goal

Keep one append-only record, per brand, of what people and Vetto decided, changed, said and spent. The future learners (memory, precedents, the judge, the ladder gate) need it to replay "what was shown, what was picked, what memory was in force" (brief section 6, Q55-Q70). The ladder gate is: top pick matches Toyesh >=70% over 14 days, and >=50% of drafts are accepted unchanged. Both numbers must come from this table.

This work adds no learning logic. It only adds capture, a backfill and a read API.

## Architecture

- **Table `learning_events`**, class B (brand-scoped), space `core`. It is append-only: BEFORE UPDATE and BEFORE DELETE triggers abort. Only the brand-scoping triggers from `scopeNewTables` and the two append-only triggers are on it.
- **`lib/ledger.js`** has three exports:
  - `record(ctx, event)`. It validates, caps, redacts and does INSERT OR IGNORE. It never throws, and returns the id or null.
  - `events(filter)` and `count(filter)`. These are the read API.
  - `provenance(extra)`. This is the auto-filled provenance.
- **Capture** is a one-line `ledger.record(...)` after each existing write commits. Taste-based signals (veto, why, undo) are hooked once in `lib/taste.js`, so all of its ~25 callers are covered with no edits.
- **Dedupe keys** are built from the source row (`taste_reasons:<id>:<k>` etc.; k is the number of decide/undo events already in the brand, because taste_reasons has no AUTOINCREMENT and ids are reused after a withdraw). They are used both live and in the backfill. The unique partial index `(brand_id, dedupe_key)` makes the backfill idempotent, and a backfill run after go-live adds nothing twice.
- **Backfill** lives in `lib/ledger-backfill.js` and `scripts/ledger-backfill.js`. It takes `--brand <slug>` and `--dry-run`, writes `source='backfill'`, sets `provenance.source='backfill'`, and sets `at` to the original timestamp.

### Schema (created on import of `lib/ledger.js`)

```sql
CREATE TABLE IF NOT EXISTS learning_events (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id),          -- no DEFAULT: a default trips defaultDue's rebuild
  kind TEXT NOT NULL CHECK (kind IN ('decide','change','say','ignore','outcome','world','cost','predict')),
  action TEXT NOT NULL,                                      -- keep|veto|why|undo|pick|edit|reorder|repaint|regenerate|send|posted|message|generation|...
  subject_type TEXT NOT NULL,                                -- not "subject": that name is in the isolation test's SHOWN list
  subject_id TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('person','vetto')),
  actor_id INTEGER,                                          -- users.id when person
  parent_id INTEGER REFERENCES learning_events(id),          -- why/undo -> the keep/veto it belongs to
  payload TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(payload) AND length(payload) <= 16384),
  provenance TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(provenance) AND length(provenance) <= 4096),
  source TEXT NOT NULL DEFAULT 'live' CHECK (source IN ('live','backfill')),
  dedupe_key TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),          -- when it happened (backfill: original time)
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))   -- when the row was written
);
CREATE INDEX IF NOT EXISTS learning_events_kind ON learning_events (brand_id, kind, at);
CREATE INDEX IF NOT EXISTS learning_events_subject ON learning_events (brand_id, subject_type, subject_id);
CREATE UNIQUE INDEX IF NOT EXISTS learning_events_dedupe ON learning_events (brand_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE TRIGGER IF NOT EXISTS learning_events_no_update BEFORE UPDATE ON learning_events
  BEGIN SELECT RAISE(ABORT, 'learning_events is append-only'); END;
CREATE TRIGGER IF NOT EXISTS learning_events_no_delete BEFORE DELETE ON learning_events
  BEGIN SELECT RAISE(ABORT, 'learning_events is append-only'); END;
```

Notes:
- `db.exec` runs `scopeNewTables` after the CREATE. This adds the `learning_events_brand` index and the `_brand_required` and `_brand_kept` triggers, because the table is in SCOPED_TABLES and empty. The column already exists, so no rebuild runs. Do not add the table to `REBUILDS` (`lib/brand-migrate.js:135`).
- The isolation test seeds every SCOPED table with text `leak-<who>-<table>` in SHOWN columns and NOT NULL columns with no default. None of the JSON-checked columns is in SHOWN, and both have DEFAULT '{}'. The kind/actor_type/source CHECK failures are retried with the first listed value by the test's regex. T1 checks that this works.
- `migrateBrands` runs `UPDATE ... WHERE brand_id IS NULL`. That matches 0 rows here, and the BEFORE UPDATE trigger fires only for rows that match, so the migration is unaffected. T1 tests this.

### `record(ctx, event)` contract

```js
record({ userId = null, vetto = false } = {}, {
  kind, action, subject: { type, id }, payload = {}, parent = null /* dedupe key or id */,
  dedupeKey = null, at = null, provenance = {}, source = 'live',
}) // -> id | null, never throws
```
- It runs under the current brand (`currentBrand()`). With no brand it does a warn-once and returns null. It must not use `B()`, because `B()` throws.
- It validates the following. A failure means a warn-once and a return of null:
  - `kind` is in the enum.
  - `action` matches `/^[a-z][a-z_]{1,31}$/`.
  - `subject.type` and `subject.id` are present.
  - The required payload keys are present for known actions (see the table below).
- Caps, applied by a walk before stringify:
  - strings are capped at 2000 characters, with an ellipsis
  - arrays are capped at 50 items
  - depth is capped at 4
  - if the JSON is still over 16 KB, the payload is stored as `{truncated:true, keys:[...]}`
- Redaction, applied by the same walk:
  - Keys matching `/token|secret|password|api[_-]?key|authorization|cookie|session|refresh|credential/i` get the value `'[redacted]'`.
  - In strings, `Bearer \S+`, `sk-[A-Za-z0-9_-]{16,}`, JWT-shaped strings (`eyJ...\.…\.…`) and `data:` URLs are replaced.
  - Any `process.env` value of length 8 or more whose name matches `/KEY|TOKEN|SECRET|PASSWORD/` is replaced.
  - Prompt and response text is never copied in. Provenance carries generation ids only.
- Provenance is auto-filled and merged under the caller's values:
  - `prompts_version`: a 12-hex sha256 over the sorted contents of `lib/prompts/*.js` plus `lib/claude/client.js`. It is computed lazily once per process. It only reads those files and never edits them.
  - `source`: 'live' or 'backfill'.
  - The callers pass `model`, `generation_ids`, and `memory: {kb_offered, playbook_version, playbook_notes, precedent_ids}` when they have them.
- The write is `INSERT OR IGNORE`, with the whole body in try/catch. Call it **after** the caller's `tx()` returns. If it ran inside the tx, a failed record could not roll back the user's write, but it would run before the commit.

### Payload per action (the fields the learners need)

| kind / action | subject | payload (required in **bold**) | Learner use |
|---|---|---|---|
| decide/keep, decide/veto | the thing (`hook_cell:<id>`, `store_cell`, `radar_item`, `proposal`, `precedent`, `gate1:<production>`, `adapt_plan`...) | **what**, verdict_label, reason?, taste_kind | Taste memory, precedents |
| decide/why | same as parent | **reason** | Reject-reason distribution (Q63) |
| decide/undo | same as parent | **undid** (action of parent) | Drop noise; regret rate |
| decide/pick | `remix_set:<id>`, `production:<id>`, `carousel:<id>`, `static:<id>` | **chosen**, **shown** [{key, what}] in shown order, **losers** [keys], round?, rating?, shadow_pick? (null for now), exploration? | Ladder gate "top pick matches", judge replay, position bias |
| change/edit | `production:<id>` / `carousel:<id>` / `static:<id>` | **changes** [{field, before, after}] | "Accepted unchanged" rate, edit distance, style memory |
| change/reorder, change/remove, change/add | `carousel:<id>` | **before** order, **after** order | Structure memory |
| change/repaint | `picture_job:<id>` | **target**, **mode** (edit/new), **instruction**, usd | What Vetto gets wrong visually |
| change/regenerate | `remix_set`, `production`, `variant_set`, `adapt_plan` | **what**, instruction?, previous_ids? | Retry rate per prompt version |
| decide/send | `production:<id>` | **channel** ('tiktok_inbox'), publish_id, account_id | Funnel |
| outcome/posted | `production:<id>` | **posted** (true), **how** (link/manual), caption_sent?, caption_live?, caption_changed? | "Accepted unchanged" after posting |
| say/message | `radar_item:<id>` / `production:<id>` / `ask_vetto` | **channel** (adapt/ask), **text**, role | Instruction memory |
| cost/generation | `generation:<id>` | **task**, ref_id, model, usd, usage {input, output}, ms, stop_reason, generation_id | Spend, prompt-version A/B (usage is nested because record() redacts any key containing "token") |
| ignore/*, outcome/checkpoint, world/*, predict/* | — | reserved, not written in this plan | Nightly job and predictions, later |

Every row also carries the following, which the learners read: `brand_id, kind, action, subject_type, subject_id, actor_type, actor_id, parent_id, at, provenance.prompts_version, provenance.model, provenance.generation_ids, provenance.memory, source`.

## Capture-point table (signal -> where)

All paths are relative to `engine/`.

| Signal | Hook at | Notes |
|---|---|---|
| veto / keep via taste (all ~25 callers) | `lib/taste.js:56` `record` | One hook. `verdict` 'no' maps to veto, 'yes' to keep, 'edit' to change/edit with `what`. Dedupe key `taste_reasons:<id>:<k>` (k = decide/undo events already in the brand; ids are reused after withdraw) |
| why (added later) | `lib/taste.js:69` `explain` | parent = `taste_reasons:<id>:<k>`, dedupe `taste_reasons:<id>:<k>:why:1` |
| undo of a taste row | `lib/taste.js:78` `withdraw` | Read the row before the DELETE and record undo with that parent. Callers: `routes/radar.js:721`, `routes/ideas.js:125`, `routes/productions.js:781` |
| hook keep/veto + undo | `lib/hooks.js:78-93` `choose` | Choosing again deletes `hook_choices`, which is recorded as undo |
| store page keep/veto + undo | `lib/store-page.js:119-135` `choose` | Same pattern |
| Gate 1 vote + reason | `routes/gates.js:86` (INSERT gate_votes in tx, 76-98) | Record after the tx. Subject `gate1:<concept id>`. Dedupe `gate_votes:<id>:<k>` (k = Gate 1 undos already recorded, since gate_votes ids are reused after an undo) |
| Gate 1 undo | `routes/gates.js:106-113` | Read the row before the DELETE. Parent = the integer id of the subject's newest keep/veto, dedupe `<that event's key>:undo` |
| proposal keep / dismiss | `lib/proposals.js:77` `use`, `:106` `dismiss` | dismiss also calls taste.record at 109. Dedupe keeps one row |
| precedent approve/reject (strength) | `lib/precedents.js:354` `setStrength` | Callers `routes/brand.js:421`, `lib/methodtests.js:197` |
| brand rule strength / proposal / veto-learn | `routes/brand.js:442`, `:452`, `:480` | Route-level |
| keep chat plan | `lib/adapt.js:263` `savePlan` | decide/keep, subject `adapt_plan:<message id>`. Dedupe `adapt_messages:<id>:keep:<k>` (k = adapt_plan keeps already recorded; messages are deleted with their save, so ids are reused) |
| pick among remixes (shown order + losers) | `lib/remix.js:216-227` `use` | `s.remixes` is the shown order and `k` is chosen. Dedupe `remix_sets:<set>:use:<k>` |
| regenerate remixes with note | `lib/remix.js:122` `start` | instruction = `note`. Write at `:188` (trace.context `'remix'` at `:199`) gives generation ids |
| pick adaptation n of analysis | `lib/production.js:280` `develop` | Auto develop records actor vetto. Losers = other `analysis.adaptations`. Dedupe `productions:<id>:pick:<g>` (g = picks already recorded for that id under any of the subject types production, carousel and static, since production ids are reused after a delete and can come back as another kind of piece; the same key shape serves all three). Developing again over an unbuilt draft records change/regenerate (`what: 'shot list'`), no key. Route `routes/productions.js:625` |
| start from original | `lib/production.js:910` `fromOriginal` | pick with chosen 'original'. Route `routes/productions.js:641` |
| carousel from adaptation | `lib/carousel.js:46` `create` | Route `routes/carousels.js:219` |
| static ad suggestion pick | `lib/statics.js:115` `create` | Route `routes/statics.js:187` |
| slide text/title edit (before/after) | `lib/carousel.js:158` `save` | Read the old slides before the overwrite. Today the before is lost. Route `routes/carousels.js:250` |
| slide look / move / remove / add | `lib/carousel.js:172`, `:183`, `:193`, `:204` | change/edit, reorder, remove, add |
| static edit | `lib/statics.js:262` `save` | before/after |
| caption edit | not editable in vetto today | Caption = `production.wordsOf(p).caption` (`lib/posted.js:163`). Hook it when the publish/carousel port adds editing. Until then, caption_changed is computed at link time (below) |
| repaint / new picture with instruction | `lib/pictures.js:263-290` `start` | INSERT picture_jobs mode/note/usd. Dedupe `picture_jobs:<id>` |
| redo pictures | `lib/production.js:502` `redoPictures` | Taste call at `routes/productions.js:671` is covered by the taste hook |
| variants create / run / retry | `lib/production.js:1285`, `:1447` (note), `:1469` | regenerate, subject `variant_set:<parent production id>`, no dedupe key (a retry legitimately repeats). Iterate with note is recorded in `routes/productions.js:744` (`instruction`, `ids`); `retryVariant` records `previous_ids` |
| more / undo Feed-Me | `lib/production.js:1353`, `:1366`; `lib/adapt.js:165`, `:177` | regenerate / undo. The production.js pair is on `variant_set:<parent id>` (undo's parent = that set's newest regenerate); no dedupe keys |
| adapt retry | `lib/adapt.js:216` `retry` | regenerate |
| adapt chat message | `lib/adapt.js:198-213` `say` (INSERT adapt_messages in tx; MESSAGE_MAX 2000) | say/message, channel adapt, subject `radar_item:<id>`, dedupe `adapt_messages:<mid>:say:<k>` (k = brand-wide say count; ids are reused). Route `routes/radar.js:788`. `sayDirections` `:127` is Vetto's directions, recorded as actor vetto |
| Ask Vetto message | none yet (only a status pill, `routes/vetto.js:313`, `lib/status.js`) | Hook it when Ask Vetto chat is built, with channel 'ask' |
| sent to TikTok inbox (posted-from-inbox "yes, sent") | `lib/ailabel.js:67-84` `sendProduction` | decide/send with publish_id. Dedupe `productions:<id>:send:<publish_id>`. Routes `routes/posting.js:94` |
| posted yes (linked) + caption changed | `lib/posted.js:75` `link` | The vid comes from the Display API with title/video_description (`lib/tiktok.js:13` VIDEO_FIELDS). Compare with `captionOf` (`:163`). Dedupe `productions:<id>:posted:<video_id>` (per post, so a re-link to a new video records; re-posts and undos must be learnable) |
| posted yes (manual) | `lib/posted.js:207` `markPosted`, `:240` `markWithoutLink` | how 'manual' |
| posted undo | `lib/posted.js:287` `unmark` (DELETE manual_posts) | decide/undo, parent = id of the newest `manual_posts:<mid>:posted:%` event (the post it undoes), dedupe `manual_posts:<mid>:undo:<g>`. Manual posts dedupe `manual_posts:<mid>:posted:<g>`, g = count of this brand's earlier events for that mid (rowids are reused). A link after a manual mark is parented to the manual row with payload supersedes 'manual' |
| posted no | not knowable live | Only absence tells. The nightly job (later) writes ignore/abandoned after N days with no post. The kind is reserved now |
| generation provenance + cost | `lib/trace.js:38-51` `record` (called from `lib/claude/client.js:77`) | cost/generation per generations row. Dedupe `generations:<id>` |
| provenance on decisions | `trace.context` ids at `lib/remix.js:199`, `lib/adapt.js:112,150,170,239`, `lib/production.js:312,1017,1360,1389`, `lib/campaigns.js:375`, `lib/ads.js` | The capture call passes `generation_ids` from the context it already has. Helper `ledger.generationsFor(task, refId)` reads the latest ids |

## Files

New:
- `engine/lib/ledger.js`
- `engine/lib/ledger-backfill.js`
- `engine/scripts/ledger-backfill.js`
- `engine/test/ledger.test.js`
- `engine/test/ledger-decide.test.js`
- `engine/test/ledger-studio.test.js`
- `engine/test/ledger-chat.test.js`
- `engine/test/ledger-posting.test.js`
- `engine/test/ledger-provenance.test.js`
- `engine/test/ledger-backfill.test.js`

Changed:
- `engine/lib/brand.js` (one line)
- `engine/lib/spaces.js` (one word)
- `engine/server.js` (one import)
- `engine/package.json` (one script)
- `engine/lib/taste.js`, `lib/hooks.js`, `lib/store-page.js`, `lib/proposals.js`, `lib/precedents.js`
- `engine/routes/gates.js`, `routes/brand.js`
- `engine/lib/remix.js`, `lib/production.js`, `lib/carousel.js`, `lib/statics.js`, `lib/pictures.js`, `routes/productions.js`
- `engine/lib/adapt.js`
- `engine/lib/ailabel.js`, `lib/posted.js`
- `engine/lib/trace.js`

### Overlap with the brand-context and prompts work

- `lib/brand.js`: T1 adds `'learning_events'` to BRAND_TABLES. This is one line, so rebase on whichever lands first. CLASS_OF picks it up as B automatically.
- `lib/spaces.js`: T1 adds one word to the `core` list (line ~35).
- `lib/prompts/*` and `lib/claude/client.js`: **read only** (the prompts_version hash). If PR2 adds per-prompt versions, swap the hash for those (an open decision). Precedent ids injected into prompts belong to the memory work. This plan only reserves `provenance.memory.precedent_ids`.
- `lib/trace.js`: T9 adds one call after the INSERT. PRICES in the same file are being changed by the OpenRouter/Spend port, so do not touch PRICES.
- `lib/taste.js`: KINDS has `feedme_rewrite`, which PR5 renames. The ledger copies `kind` as `taste_kind`, so it is fine with either name. `routes/productions.js` and `routes/radar.js` "more-feedme" are also PR5 territory.
- `lib/production.js` and `lib/carousel.js`: the carousel and publish ports also edit these. Keep each hook to one line after the existing write.

## Parallel groups

T1 -> T2 -> T3 run in sequence (one file, `lib/ledger.js`). After T3, the groups below touch disjoint files and can run in parallel. T10 depends on T4-T9 only for dedupe-key agreement: use the key list in this plan and you can run it in parallel too. T11 runs last.

| Task | Touches | Test file |
|---|---|---|
| T1 | lib/ledger.js (new), lib/brand.js, lib/spaces.js, server.js | test/ledger.test.js |
| T2 | lib/ledger.js | test/ledger.test.js |
| T3 | lib/ledger.js | test/ledger.test.js |
| T4 (A) | lib/taste.js, lib/hooks.js, lib/store-page.js, lib/proposals.js, lib/precedents.js | test/ledger-decide.test.js |
| T5 (A2) | routes/gates.js, routes/brand.js, lib/adapt.js:263 only | test/ledger-decide.test.js (append) |
| T6 (B) | lib/remix.js, lib/production.js, lib/carousel.js, lib/statics.js, lib/pictures.js, routes/productions.js | test/ledger-studio.test.js |
| T7 (C) | lib/adapt.js (say, retry, moreFeedMe, undoFeedMe) | test/ledger-chat.test.js |
| T8 (D) | lib/ailabel.js, lib/posted.js | test/ledger-posting.test.js |
| T9 (E) | lib/trace.js | test/ledger-provenance.test.js |
| T10 | lib/ledger-backfill.js, scripts/ledger-backfill.js, package.json | test/ledger-backfill.test.js |
| T11 | none (checks) | full suite |

T5 and T7 both touch `lib/adapt.js` in different functions. Run them one after the other, or give `savePlan` to T7.

Test command for each task (from the repo root):
```
cd engine && node --test --import ./test/setup.js test/<file>.test.js
```
Each new test file follows `test/taste.test.js`:
- `import './as-feedme.js'`
- set `ENGINE_DATA_DIR` to an mkdtemp
- dynamically import lib and server.js
- for the isolation checks, enter a second brand with `withBrand`

## Tasks

### Task 1. Table, triggers, registration

Files: `engine/lib/ledger.js` (new: schema only), `engine/lib/brand.js` (add `'learning_events'` to BRAND_TABLES), `engine/lib/spaces.js` (add to `core`), `engine/server.js` (`import './lib/ledger.js'`).

Write these tests first in `engine/test/ledger.test.js`:
1. `learning_events exists, is scoped, and is in core`. Check that `SCOPED_TABLES` includes it, that `CLASS_OF.learning_events === 'B'`, and that the spaces map gives `core`. Expected failure: the table is missing, or `CLASS_OF` is undefined.
2. `rows cannot be updated or deleted`. Insert a row (with brand_id), then expect both `UPDATE learning_events SET action='x' WHERE brand_id = ?` and `DELETE FROM learning_events WHERE brand_id = ?` to throw /append-only/. Expected failure: no such table.
3. `an insert with no brand is refused by the brand trigger, not NOT NULL`. `INSERT INTO learning_events DEFAULT VALUES /* every brand */` must throw /a row needs its brand/. This is the same check that `test/brand-isolation.test.js` test 3 makes. If the message is NOT NULL instead, add a CHECK or move the columns, so that the isolation test passes.
4. `migrateBrands leaves the ledger alone`. Run `migrateBrands()` (as `test/brand-migrate.test.js` does) and expect no throw.

Then run the existing tests unchanged, so they pick the table up automatically:
`node --test --import ./test/setup.js test/brand-isolation.test.js test/brand-migrate.test.js test/spaces.test.js test/brand-scope.test.js`. All four must pass with no edits to them. This proves the isolation test seeds and checks `learning_events` by itself. Add an assertion in `ledger.test.js` that the isolation test's table list (SCOPED_TABLES) contains `learning_events`, so that a later removal fails loud.

Implement: the schema block above, `db.exec` on import.

Command: `cd engine && node --test --import ./test/setup.js test/ledger.test.js`

Commit: `Learning ledger table: append-only, brand-scoped, in Core`

### Task 2. `record(ctx, event)`

Files: `engine/lib/ledger.js`.

Write these tests first (append to `test/ledger.test.js`):
1. `record writes one row with defaults`. Check kind, action, subject, actor_type 'person', actor_id, source 'live', provenance.prompts_version (12 hex), and `at`. Expected failure: `record is not a function`.
2. `record never throws`. Each of these calls returns null and does not throw:
   - a bad kind
   - a missing subject
   - a payload with a cycle
   - a BigInt in the payload
   - a call outside `withBrand` (use `runWithoutBrand`, or a bare `await import` in a context with no brand)
   - a forced SQL error (monkeypatch: drop the prepare cache by passing a subject.id that is an object)
3. `record redacts secrets`. Pass payload `{access_token:'abc12345', note:'Bearer xyz.abc', nested:{apiKey:'sk-...16+chars'}}`. Also set `process.env.TEST_SECRET_TOKEN='s3cr3tvalue'` and pass that value inside a string. Check that the stored JSON contains none of the raw values. Expected failure: the raw values are stored.
4. `record caps size`. Check that a 5000-character string is cut to 2000, that a 200-item array is cut to 50, and that a 40 KB payload is stored as `{truncated:true}`. Expected failure: a CHECK constraint failure (record must catch it) or no cap.
5. `dedupeKey makes a second record a no-op`. Call record twice with the same key. Expect one row, and expect the second call to return null. Expected failure: two rows.
6. `parent as a dedupe key resolves to the parent's id`.

Implement: `record`, the walk (cap and redact), `provenance()`, and warn-once (`console.warn` once per message, so logs stay quiet).

Command: `cd engine && node --test --import ./test/setup.js test/ledger.test.js`

Commit: `Ledger record(): validated, capped, redacted, never throws`

### Task 3. Read API for the learners

Files: `engine/lib/ledger.js`.

Write these tests first (append):
1. `events filters by kind, action, subject and since, in id order`. Expected failure: `events is not a function`.
2. `events and count see only the current brand`. Write rows as Feed Me, then `withBrand(T)`. Check that `events()` returns [] and `count()` returns 0. Expected failure: not a function, or a leak.
3. `afterId pages`, with `limit` capped at 1000.

Implement:
- `events({kind, action, subjectType, subjectId, since, afterId, limit=500})` returns rows with payload and provenance parsed.
- `count(same filter)`.
- `generationsFor(task, refId, n=5)`, which reads generation ids for provenance (the generations table is nullable-brand, so filter `brand_id = ?`).
- Every SQL statement contains `brand_id = ?`, because the guard needs it.

There is no learning logic here.

Command: `cd engine && node --test --import ./test/setup.js test/ledger.test.js`

Commit: `Ledger read API: events and count by brand, kind, subject, since`

### Task 4. Decide capture: taste, hooks, store page, proposals, precedents (parallel group A)

Files:
- `engine/lib/taste.js` (record `:56`, explain `:69`, withdraw `:78`)
- `engine/lib/hooks.js` (`:78-93`)
- `engine/lib/store-page.js` (`:119-135`)
- `engine/lib/proposals.js` (`:77`, `:106`)
- `engine/lib/precedents.js` (`:354`)

Write these tests first in `engine/test/ledger-decide.test.js`:
1. `a taste veto, its why, and its withdraw make three linked events`. Use `taste.record({kind:'radar_save', refId, verdict:'no'})`, then `explain(id, 'off brand')`, then `withdraw(kind, refId)`. Expect three rows, veto → why → undo, where the why and the undo have parent_id equal to the veto's id. Expected failure: 0 rows.
2. `choosing a hook cell keeps it; choosing again records undo` (`hooks.choose`).
3. `store page choose` (the same).
4. `using a proposal records keep; dismissing records veto once` (dedupe against the taste hook).
5. `setStrength records decide/approve with from/to` (and no row when it returns false).
6. `a failing ledger never breaks the user action`. Stub `ledger.record` to throw, by using an exported test seam `ledger._failNext()`, and check that `taste.record` still returns its id.

Implement: one `ledger.record(...)` after each write. For withdraw, select the row before the DELETE.

Command: `cd engine && node --test --import ./test/setup.js test/ledger-decide.test.js`

Commit: `Ledger capture: keep, veto, why and undo from taste, hooks, store page, proposals, precedents`

### Task 5. Decide capture: gates, brand routes, saved chat plan (group A2)

Files: `engine/routes/gates.js` (`:76-98` vote, `:106-113` undo), `engine/routes/brand.js` (`:442`, `:452`, `:480`), `engine/lib/adapt.js` (`savePlan :263` only).

Write these tests first (append to `test/ledger-decide.test.js`, using supertest-style requests the way `test/gates*.test.js` does; grep for the existing pattern):
1. `a Gate 1 vote records decide with reason; undo records undo`. Expected failure: 0 rows.
2. `rule strength change from the brand route records decide`.
3. `savePlan records keep on adapt_plan`.

Command: `cd engine && node --test --import ./test/setup.js test/ledger-decide.test.js`

Commit: `Ledger capture: Gate 1 votes, brand rule decisions, saved chat plans`

### Task 6. Studio capture: picks, edits, repaint, regenerate (group B)

Files:
- `engine/lib/remix.js` (`:122` start, `:216-227` use)
- `engine/lib/production.js` (`:280` develop, `:502` redoPictures, `:910` fromOriginal, `:1285`, `:1353`, `:1366`, `:1447`, `:1469`)
- `engine/lib/carousel.js` (`:46`, `:158`, `:172`, `:183`, `:193`, `:204`)
- `engine/lib/statics.js` (`:115`, `:262`)
- `engine/lib/pictures.js` (`:263-290`)
- `engine/routes/productions.js` (`:744` only)

Write these tests first in `engine/test/ledger-studio.test.js`:
1. `using remix k records pick with shown order and losers`. Seed a remix_set with 3 remixes and call `use(set, 1)`. Expect `payload.shown` keys to be [0,1,2], `chosen` to be 1, and `losers` to be [0,2]. Expected failure: 0 rows.
2. `develop(n) records pick of adaptation n with the other adaptations as losers; auto develop records actor vetto`.
3. `saving carousel slide text records edit with before and after`. Seed 2 slides, change slide 2's text, and expect `changes` to be [{field:'slides[1].text', before, after}]. Saving with no change writes no row. Expected failure: 0 rows, or a before that is already overwritten.
4. `moving a slide records reorder with before/after order`.
5. `a picture repaint records repaint with its instruction and usd`.
6. `remix start with a note records regenerate with instruction`.
7. `"accepted unchanged" is derivable`. For a production with a pick and no edit events, `count({kind:'change', subjectType:'production', subjectId})` returns 0.

Implement: capture after each write. In `carousel.save`, read the current slides first and diff by field.

Command: `cd engine && node --test --import ./test/setup.js test/ledger-studio.test.js`

Commit: `Ledger capture: picks with shown order and losers, slide edits, repaints, regenerations`

### Task 7. Chat capture (group C)

Files: `engine/lib/adapt.js` (`:198-213` say, `:127` sayDirections, `:216` retry, `:165` moreFeedMe, `:177` undoFeedMe).

Write these tests first in `engine/test/ledger-chat.test.js`:
1. `a chat message records say with channel adapt and the text (capped 2000)`. Expected failure: 0 rows.
2. `Vetto's directions record say with actor vetto`.
3. `retry and more Feed-Me record regenerate; undo Feed-Me records undo`.
4. `a message containing a token-shaped string is stored redacted`.

Command: `cd engine && node --test --import ./test/setup.js test/ledger-chat.test.js`

Commit: `Ledger capture: adapt chat messages and regenerations`

### Task 8. Posting capture (group D)

Files: `engine/lib/ailabel.js` (`:67-84`), `engine/lib/posted.js` (`:75` link, `:207`, `:240`, `:287`).

Write these tests first in `engine/test/ledger-posting.test.js`. Stub the TikTok calls the way the existing posting tests do (grep `test/posting*.test.js` / `test/posted*.test.js`).
1. `sending to the TikTok inbox records send with publish_id`. The stub's token must not appear anywhere in the row. Expected failure: 0 rows.
2. `linking a posted video records posted with how=link and caption_changed`. The stubbed vid has a video_description different from `captionOf`, so expect `caption_changed: true` and both captions stored.
3. `markPosted records posted how=manual; unmark records undo with parent`.
4. `linking twice records posted once` (dedupe).

Command: `cd engine && node --test --import ./test/setup.js test/ledger-posting.test.js`

Commit: `Ledger capture: inbox sends, posted links and manual posts, caption changed`

### Task 9. Generation provenance and cost (group E)

Files: `engine/lib/trace.js` (`:38-51` record only. Do not touch PRICES).

Write these tests first in `engine/test/ledger-provenance.test.js`:
1. `a generation records cost with model, usd, tokens and generation_id, and no prompt or response text`. Call `trace.record({... prompt:'SECRET PROMPT', response:'RESP'})` and check that the event exists and that its JSON contains neither string. Expected failure: 0 rows.
2. `a generation with no brand (brand_id null) records nothing and does not throw`.
3. `ledger.generationsFor(task, refId) returns the ids just written`.

Command: `cd engine && node --test --import ./test/setup.js test/ledger-provenance.test.js`

Commit: `Ledger capture: per-generation cost and provenance`

### Task 10. Backfill with dry run

Files: `engine/lib/ledger-backfill.js` (new), `engine/scripts/ledger-backfill.js` (new; pattern `scripts/precedents.js` + `scripts/brand-arg.js`), `engine/package.json` (`"ledger:backfill": "node scripts/ledger-backfill.js"`).

Sources, each written with `source='backfill'`, `at` = the source time, and the same dedupe keys as live capture:

| Source | Event | Dedupe key |
|---|---|---|
| taste_reasons (+ reason/reason_at) | keep/veto/edit, + why | `taste_reasons:<id>:0`, `taste_reasons:<id>:0:why:1`. Skip a row only when live capture wrote that very row: a live-source event whose key starts `taste_reasons:<id>:` (live keys carry a brand-wide `:<k>`, ids are reused after a withdraw). Not a skip by subject: a subject (a picture, a radar save) can hold several rows, and the older ones are history |
| gate_votes (gate 1) | decide keep/veto + reason | `gate_votes:<id>:0`, subject `gate1:<concept_id>`. Skip a vote only when a live-source event has a key starting `gate_votes:<id>:` (several people vote on one concept); a vote whose concept is gone is counted skipped |
| hook_choices, store_choices | keep/veto | keep `hook_choices:<ref>:keep:1`, veto `hook_choices:<ref>:veto:0` (`<ref>` is the cell's subject id; same for `store_choices`). Live keep is `:keep:<n>` and a live veto goes through taste, so skip when the cell subject already has any keep/veto/edit event |
| brand_proposals (decided) | keep/veto | used `brand_proposals:<id>:use`, dismissed `brand_proposals:<id>:dismiss` (live dismiss goes through taste); skip when the proposal subject already has a keep/veto/edit event |
| remix_sets.used | pick with shown/losers | `remix_sets:<set>:use:<k>` |
| productions from an adaptation | pick. Losers come from the *current* analysis, so mark `payload.approx: true`. Skip any id that already has a pick event under any of the subject types `production:<id>`, `carousel:<id>` or `static:<id>`, checked by subject, not by key (live keys carry `:<g>`) | `productions:<id>:pick:0` |
| adapt_messages | say (user rows), subject `radar_item:<item id>` as live. Skip any message id that already has a say event with `json_extract(payload,'$.message_id') = id` (live keys carry a brand-wide `:say:<k>`, so a key check cannot catch them). Rows with saved_as become keep (subject `adapt_plan:<id>`) | say: `adapt_messages:<id>:say:backfill`; keep: `adapt_messages:<id>:keep:0`, skipped when the subject already has a ledger event |
| carousel edits vs brief beats (as `lib/decisions.js` reads them) | edit with before=beat, after=slide. A carousel that already has a live edit is skipped whole (its live edits compare against earlier saves, not beats) | `carousels:<id>:edit:backfill` |
| picture_jobs | repaint/new with note, usd. Rows whose error starts `Not started:` are skipped (live records none for them) | `picture_jobs:<id>` |
| productions.publish_id / tiktok_video_id, manual_posts | send / posted | `productions:<id>:send:<publish_id>`, `productions:<id>:posted:<video_id>` (tiktok_video_id) and `manual_posts:<mid>:posted:0` (manual_posts rows, g=0; skip mids that already have ledger events), so re-posts and undos stay learnable |
| db `decisions` (sprints) | decide with outcome/evaluation | `decisions:<id>` |
| generations (brand_id not null) | cost | `generations:<id>` |

Lost for good, so state this in the script's output: withdrawn taste rows, deleted gate votes, unmarked manual posts, and the "before" of past slide edits beyond the brief beat.

Write these tests first in `engine/test/ledger-backfill.test.js`:
1. `dry run counts per source and writes nothing`. Seed one row per source, call `backfill({dryRun:true})`, and expect counts > 0 with `ledger.count()` returning 0. Expected failure: module not found.
2. `backfill is idempotent`. Run it twice. The second run inserts 0, and the total is unchanged. Expected failure: duplicate rows.
3. `backfill does not duplicate live capture`. Make a live `taste.record` and then backfill. Expect one row for that taste id.
4. `backfill marks source and provenance backfill, and keeps the original time in at`.
5. `backfill only touches the given brand`. Seed brand T, backfill Feed Me, and expect T to have 0 rows.

Command: `cd engine && node --test --import ./test/setup.js test/ledger-backfill.test.js`

Commit: `Ledger backfill: idempotent, dry-run, from taste, votes, picks, chat, posting, sprints, generations`

### Task 11. Full check

Files: none.

Run `cd engine && npm test` (the full suite, which includes brand-isolation, brand-scope, brand-migrate and spaces). Then run `node scripts/ledger-backfill.js --brand feedme --dry-run` against a copy of the dev DB, never the live one, and read the counts.

Report anything not run. Do not commit unless Toyesh asks.

Commit: none, or `Ledger: fix-ups from the full run` if needed.

## Open product decisions

1. **Erasure vs append-only.** Brand deletion or user erasure (PR6) cannot DELETE rows while the triggers are in force. Choose either a migration that drops the triggers for a brand delete, or a tombstone and redaction policy.
2. **Outcome and world: copy or join?** This plan reserves the kinds and copies nothing from metric_snapshots, tiktok_video_snapshots or radar_items. The nightly job would write checkpoint events (24h/48h/7d vs median). Is that what is wanted?
3. **Prompt version granularity.** Is a coarse hash over `lib/prompts/*` enough, or are per-prompt versions needed after PR2?
4. **Reject reasons: a fixed list (D52, Q63) or free text plus chips?** Today `why` is free text.
5. **Shadow pick.** Record Vetto's own top choice next to each pick once the judge exists. The field `payload.shadow_pick` is reserved and is null for now.
6. **Autosave edits.** Coalesce slide edits within N seconds into one event, or keep every save? The plan keeps every save that changes something.
