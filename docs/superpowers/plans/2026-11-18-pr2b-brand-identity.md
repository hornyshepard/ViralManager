# PR2b Brand Identity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended), or execute it inline in this session, to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every brand 1 identity value that PR2a left in runtime code moves into brand 1's kit, and runtime code reads it from `brandCtx()`. The values are the name forms, the mascot (BLOB), the palette, the fonts, the logo, the brand book, the picture looks, the pronunciations, the own words and all FeedMe UI copy in `routes/` and `public/`. Brand 1 output stays byte-identical. A brand with no value gets a neutral fallback or a loud `KitError`, never FeedMe text.

**Architecture:** PR2a's kit (`lib/brand-kit.js` SCHEMA, one `brand_settings` row per group) gains fields in `identity`, `words`, `content` and `characters`, plus two new groups, `look` and `book`. Brand 1's values are copied verbatim into `scripts/brand1-kit.js`, each with a source comment. `lib/brandbook.js` stops holding FeedMe data. It becomes a set of pure functions of `ctx`: `lookOf(ctx)`, `kitText(ctx)`, `asksForKit(text, ctx)`, `emWidth(text, font, ctx)`. Every importer reads through those functions. Existing kit rows gain the new fields through a new field-level `importKit` mode, `'fields'`, at engine start. No asset moves: brand 1's logo files stay in `public/feedme/`, and the folder name now comes from the kit (`look.logo.dir`).

**Tech Stack:** Node 24 ESM, Express, `node:sqlite`, `node:test`, `Intl`; Python with fontTools for `scripts/font-widths.py` (already used). No new dependency.

**Spec:**
- `/Users/toyesh.chakravorty/Documents/Coding/reelmill/docs/handoff/viralmanager-multibrand-prompt.md`, sections 4.x (identity, brandbook), 7.3 (leftover check), 8 and D3 (snapshots byte-identical).
- `/Users/toyesh.chakravorty/Documents/Coding/reelmill/docs/handoff/vetto-goal-brief.md`, sections 3-4. The goal brief wins over the other briefs.
- The PR2a plan and notes, which this plan continues:
  - `docs/superpowers/plans/2026-11-18-pr2a-brand-context.md`, section "Out of PR2a".
  - `docs/superpowers/plans/2026-11-18-pr2a-pr-notes.md`, section "Follow-ups".

## Global Constraints

- **Dependencies and validation.**
  - Add no new dependency or abstraction.
  - Every new field is validated in `lib/brand-kit.js` with the existing Spec types, and every text has a `max`.
  - Writes reject unknown keys. Reads drop them (`drop: true`), as PR2a does.
- **Snapshots (D3).**
  - The 53 FeedMe prompt snapshots and `exports.txt` in `engine/test/snapshots/prompts/` stay byte-identical. That is all 55 files.
  - Never run `UPDATE_SNAPSHOTS=1`. Any snapshot diff is a bug.
- **No FeedMe fallback.**
  - Runtime code holds no FeedMe literal. A missing kit value takes one of two paths:
    - (a) A neutral fallback named in the task: hide the control, use `core.name`, or use `NEUTRAL_LOOK`.
    - (b) A `KitError` naming the brand and the dotted path.
  - The forbidden word list stays only in `engine/test/brand1-words.js`.
- **Brand 1 output unchanged.** This covers the following, for brand 1:
  - prompts and statics HTML
  - the Hypit SVML
  - the `/brand/book` page and `/brand/book.json`
  - drop pages and download file names
  - the URLs under `/static/feedme/`
  - The only exceptions are the UI copy changes listed in PO decision 4.
- **Leftover check.**
  - When a task brings a `(file, term)` count to 0, it deletes that `engine/test/leftover-allow.json` entry. When a count goes down, the task lowers the entry's `max` to the new count.
  - The test fails on stale entries, so this cannot wait until the end.
- **Secrets, commits and deploys.**
  - Never print, log or commit secrets.
  - Commit messages have no attribution lines.
  - Never push. Nothing goes to production. Toyesh approves the merge.
- **Data changes (D20).** The new `'fields'` import mode has `--dry-run` through `scripts/brand1-import.js`. Its rollback is the existing `removeKit` followed by a re-import.
- **Commands** (run from the worktree root):
  - one file: `cd engine && node --test --import ./test/setup.js test/<file>.test.js`
  - snapshots: `cd engine && node --test --import ./test/setup.js test/prompts-snapshot.test.js`
  - leftover check: `cd engine && node --test --import ./test/setup.js test/leftover.test.js`
  - full suite: `cd engine && node --test --import ./test/setup.js 'test/*.test.js'`
  - Timing tests can flake under load. Re-run a failing file on its own before you treat the failure as real.

## Review Focus

1. **A brand with no mascot** (the AI-news account, `identity.mascot.name = ''`). Expected:
   - No mascot checkbox in the pictures, statics or productions UI.
   - No mascot check in `production.checks()`.
   - No "reference sheet" line in the doctor.
   - No "undefined" in a shot prompt.
   - Task 6 tests the lib side and Task 10 tests the route side, each with Test Brand.
2. **A brand with no `look` group** (no palette, fonts or logo yet). Expected:
   - Statics and pictures render with `NEUTRAL_LOOK`, not with FeedMe pink.
   - The panel logo falls back to Vetto's own `public/brand/` mark. The feedme app icon is never used.
   - `/brand/book` says the brand has no book yet.
   - Task 4 tests `lookOf({})` and Task 5 tests the logo and the book page.
3. **An existing staging database where PR2a already wrote the brand 1 kit rows.** Expected:
   - At the next start, brand 1 gains the new fields (`look`, `book`, `identity.mascot.draw`, ...).
   - Values already set are kept.
   - Brand 2 rows are untouched.
   - Task 2 tests this on a database seeded with PR2a-shaped rows.
4. **Public pages outside a signed-in brand** (`/d/:slug` drop pages, `/legal/*`, `/r16/data.json`). Expected:
   - Each resolves its brand from the row it shows (the drop's `brand_id`) or uses Vetto's own name.
   - None calls `brandCtx()` without an active brand, which throws `NoBrand`.
   - Task 5 (drop page) and Task 11 (legal) each test the unauthenticated request.
5. **The radar-adapt chat asking for the kit** ("which fonts?") on a brand with no book. Expected:
   - `kitText(ctx)` returns the look lines with no "brand book p." page reference and no FeedMe word.
   - `asksForKit` still fires on "colours", "logo" and the brand's own mascot or font names, never on "blob" for another brand.
   - Task 4 tests this.

## Decisions taken in this plan (justified; no PO input needed)

- **Assets do not move.**
  - Brand 1's `public/feedme/face.svg` and `app-icon.png` stay where they are.
  - The folder is named by `look.logo.dir` (regex `^[a-z0-9-]+$`). It cannot be one of the reserved `public/` folders, which `brand-kit.js` checks against the list `RESERVED_ASSET_DIRS`. The value for brand 1 is `'feedme'`.
  - Code builds `/static/${dir}/${file}` and `engine/public/${dir}/${file}`. So these stay byte-identical: the URLs, the stored references, the `kitText` line "engine/public/feedme/face.svg" (it is in `campaign-channels.txt`), `test/flow.test.js:246` and `test/compression.test.js:298`.
  - `face.svg` is brand 1's own artwork. Its four allow-list entries are re-sliced from PR2b to `import-data`, with the reason "brand 1's own logo file: data, not code; per-brand upload is PR3 (R2)".
- **`kitText` is composed from kit fields, not stored as text.** The wording that is generic ("the ground", "the structure", "Use the file; never redraw it") stays in code. Brand words and values come from the kit. The snapshot `campaign-channels.txt` is the byte oracle.
- **The width tables move to `lib/font-widths.js`.**
  - The `ADVANCE` and `OTHER` tables in `brandbook.js` are font data, not brand data.
  - `scripts/font-widths.py` adds `LilitaOne-Regular.ttf` and `Onest-Variable.ttf` (AXES `{'wght': 600}`).
  - `emWidth` looks up `WIDTHS[fontFile]`. The `font-widths.js` `€` count rises, so its `permanent` allow-list `max` changes from 21 to the new count. Count it with the leftover test output, not by hand.
- **The Branded-video faces stay in the font library.**
  - `lib/text-looks.js` keeps `FACES.display` and `FACES.reading` as library faces (Lilita One and Onest). It declares them inline instead of importing `FONTS` from brandbook.
  - A brand whose `look.fonts` files are not in the library gets the `native` face for its Branded words. Per-brand font upload is PR3.
- **The mascot is read in one place.** `lib/shots.js` replaces `export const MASCOT = 'BLOB'` with `export const mascotOf = (ctx = brandCtx()) => ctx.identity.mascot.name ? ctx.identity.mascot : null`. Every mascot reader goes through it. This also closes the PR2a follow-up "unify the radar-adapt mascot name with `mascotLine`".
- **`look.colours` is a list of named entries with roles,** so code can ask for "the accent" without knowing it is pink. Brand 1 keeps every one of its 11 names. Code that today writes `COLOURS.butter` and the like calls `colour(ctx, 'butter')`, which throws `KitError` when the name is missing.
- **Money in statics, board and copylint** uses PR2a's `money(amount, ctx.market)` and `moneyPattern(ctx.market)` from `lib/market.js`. Brand 1's ICU output (`€5`) is already pinned in `test/market.test.js`.
- **Section-name lookups.** `statics.js:102` queries `section = 'Offer: what only FeedMe does'`. It becomes `section LIKE 'Offer: what only %'`, which matches the brandview regex `/^offer: what only/i`. The stored section names stay, because they are PR4 data (see decision 5).
- **Identifier hits** are re-sliced to PR5 with reason "rename pending (PR5)" and exact maxes. They are not renamed in PR2b. The list:
  - `moreFeedMe`, `undoFeedMe`, `canMoreFeedMe`, `/more-feedme`
  - `feedme_version`, `why_for_feedme`
  - the `'@feedme'` provider path in `doctor.js`
  - `WORDS_TAG = 'feedme-words:'` in `voice.js`, which is a Hypit protocol tag
  - Renaming them changes JSON keys, URLs and a provider protocol, which is PR5's scope. See PO decision 1.

## Out of PR2b

- **PR4:**
  - `lib/db.js` `SEED_RULES`, `BRAND_SECTIONS_ADDED` and the section names with "FeedMe" in them. These are stored rulebook keys and need a migration.
  - The users seed (Dumitru, Alina).
  - All of these are allow-listed as PR4 already.
- **PR3:**
  - Per-brand asset upload (logo, mascot sheet, fonts) to R2.
  - tiktok-ads `ACCOUNT`, downloads `GOAL`, store-page.
  - The r5charts and lens static territory copies, beyond reading the new `/r16/data.json` brand block.
- **PR5:** the identifier renames listed above.
- **A kit editor UI.** When it comes, `claim_patterns` needs a ReDoS check first (PR2a follow-up). PR2b adds no regex-valued field.
- **`brand_settings` missing from the brand-scope lint `SCOPED_TABLES`.** This is a PR2a follow-up. Mention it in the PR notes, do not fix it here.
- **Demo-slice replies** (`lib/tiktok.js` demo cover URL and the like).

---

## Waves and parallelism

| Wave | Tasks | Notes |
|---|---|---|
| A | 1, 3 | Parallel. Task 1 owns `brand-kit.js`, `brand1-kit.js` and the Test Brand fixture. Task 3 owns `font-widths.py`, `font-widths.js` and the `emWidth` body in `brandbook.js`. |
| B | 2 | Needs 1. Owns `brand-kit-write.js` and `brand-migrate.js`. |
| C | 4 | Needs 1, 2 and 3. Rewrites `brandbook.js` and changes the import lines in its 8 importers. It goes alone because it touches files that later tasks own. |
| D | 5, 6, 8, 9 | Parallel. The file sets are disjoint (each task lists its files). |
| E | 7, 10, 11, 12 | Parallel. Disjoint file sets. 7 and 10 consume `mascotOf` and `sheetPath` (6). |
| F | 13 | Needs everything. Allow-list close-out, isolation sweep, PR notes. |

**Shared-file watch:**
- `engine/test/leftover-allow.json`: every task edits it, but each task touches only the lines for its own files. Run the tasks of a wave one at a time in this worktree, or rebase line by line.
- `engine/test/brand-book.test.js`: tasks 4 and 5, which are in different waves.
- `engine/lib/hypit-source.js` and `engine/lib/pictures.js`: Task 4 changes only their `brandbook` import line and its uses. Task 6 owns the rest.
- `engine/lib/statics.js`: Task 4 changes only the import line. Task 7 owns the rest, including the BLOB sheet bits, through `mascotOf` from Task 6, which is why Task 7 is in wave E.
- `engine/routes/brand.js`: Task 4 changes only the import line. Task 5 owns the rest.

---

### Task 1: Kit schema additions, brand 1 values and the Test Brand fixture

**Files:**
- Modify: `engine/lib/brand-kit.js` (SCHEMA, `GROUPS`, `RESERVED_ASSET_DIRS`)
- Modify: `engine/scripts/brand1-kit.js`. Copy each value verbatim from its current code location and give it a source comment naming that file and line.
- Modify: `engine/test/fixtures/testbrand-kit.js`. Test Brand gets an invented look: no mascot, no book, USD.
- Test: `engine/test/brand-kit.test.js`, `engine/test/brand1-import.test.js`

**Interfaces:**
- Produces:
  - `GROUPS` gains `'look'` and `'book'`, which makes 15 groups.
  - New SCHEMA fields are listed in the table below. Text limits are 120 for short fields (`short`) and 600 for sentences (`sentence`) unless noted.
  - `RESERVED_ASSET_DIRS: string[]` holds the current top-level folders under `engine/public/` except `feedme`. List them with `ls`.

| Group | New fields (brand 1 value source) |
|---|---|
| identity | `everyday_name` (short; `'Feed Me'`, from brandbook NAME.everyday). `site` (short; NAME.site). `default_tags` (list max 6 of short; `['#FeedMe', '#FoodHumor']` from routes/sprints.js:312). `mascot` gains `sheet` (regex `^$\|^[\w.-]+\.(png\|jpg\|webp)$`; `'blob-sheet.png'`), `in_book` (bool; false), `shot_look` (sentence; shots.js `MASCOT_LOOK`), `draw` (text max 1200; hypit-source.js `MASCOT_LOOK`), `motion` (sentence; shots.js:151 line) and `sheet_role` (sentence; the pictures.js ROLES.sheet text). `pronounce` (list max 20 of `{word: short, say: short}`; voice.js `PRONOUNCE`, in the same order). |
| words | `own_words` (list max 40 of short; originality.js `OURS`). `common_caps` (list max 80 of short). It holds only the domain words of textcheck.js `COMMON_CAPS`, such as student, students and the food words. The generic English words stay in code. |
| content | Each entry in `territories` gains an optional `short` (short; the lens.js SHORT map and the r5charts labels). |
| characters | Each entry gains `look` (sentence) and `image` (regex `^$\|^[\w.-]+\.(jpg\|png\|webp)$`). Brand 1 gets Fred May (role, the PS2 look, `fred-may.jpg`) and Frank Mey (role, the realistic look, `frank-mey.jpg`), copied from `public/r16/spaces/core.js`. |
| look (new) | `colours` (list max 16 of `{name: short, hex: /^#[0-9A-F]{6}$/, role: enum ground\|structure\|impulse\|lift\|accent, note: short, look: short}`). Brand 1 has 11 entries in brandbook `COLOURS` order. `note` holds the kitText words ("the ground", ...). `look` holds the pictures words ("warm cream", "deep ink brown", "bright pink"). `fonts` (`{display, reading, reading_bold}`, each `{family: short, file: /^[\w.-]+\.(ttf\|otf\|woff2?)$/}`). `logo` (`{dir: /^[a-z0-9-]+$/ not in RESERVED_ASSET_DIRS, face: file, app_icon: file, ink: hex, accent: hex, ratio: number 0.1-10, alt: short}`). |
| book (new) | `source` (sentence; brandbook `SOURCE`). `pages` (`{colours, typefaces, face, name}`, each short: `'8-9'`, `'10-11'`, `'5'`, `'2'`). `chapters` (list max 20 of `{title: short, pages: short, text: max 800}`; brandbook `CHAPTERS`, verbatim). `name_rule` (sentence; the kitText "(one word, lowercase, with "plz")" words). |

- [ ] **Step 1: Write the failing tests.**
  - In `brand-kit.test.js`:
    - `look rejects a bad hex`: `validateGroup('look', {colours:[{name:'x', hex:'#ff2f8', role:'accent', note:'', look:''}]})` throws `/kit:look: colours\[0\]\.hex/`.
    - `look rejects a reserved asset dir`: `logo.dir:'fonts'` throws `/logo\.dir/`.
    - `look rejects a font path`: `fonts.display.file:'../x.ttf'` throws.
    - `book chapter text over 800 throws`.
    - `identity.pronounce entries need word and say`.
    - `empty look and book are valid`: `validateGroup('look', {})` returns defaults with `colours: []`.
  - In `brand1-import.test.js`:
    - `brand 1 kit carries the identity`. After `validateKit(BRAND1_KIT)`, check that `look.colours.length === 11`, `look.colours.find(c => c.role==='impulse').hex === '#FF2F89'`, `book.chapters.length === 12` and `identity.mascot.sheet === 'blob-sheet.png'`.
    - Check that `book.chapters` deep-equals the current brandbook `CHAPTERS`. Capture the current value into the test as an import from a frozen copy at `test/fixtures/brand1-book-chapters.json`, which you generate once with a script.
  - In the Test Brand fixture test (already in `brand1-import.test.js`): `findForbidden(JSON.stringify(TESTBRAND_KIT))` is `[]`.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/brand-kit.test.js test/brand1-import.test.js`. Expected: FAIL on the unknown group `look`.
- [ ] **Step 3: Implement** the SCHEMA entries with the existing helpers (`short`, `sentence`, `text(max)`, `list`, `bool`). Fill `brand1-kit.js` with a script that imports the current constants and prints JSON, then paste the output with source comments. Do not retype the 12 chapters.
- [ ] **Step 4: Run** the same command, then `test/prompts-snapshot.test.js`. Expected: PASS for both, with no snapshot diff, because no reader changed yet.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/brand-kit.js engine/scripts/brand1-kit.js engine/test/fixtures/ engine/test/brand-kit.test.js engine/test/brand1-import.test.js
git commit -m "Kit identity, look and book groups, with brand 1 values"
```

### Task 2: Field-level backfill of existing kit rows

**Files:**
- Modify: `engine/lib/brand-kit-write.js` (`importKit`)
- Modify: `engine/lib/brand-migrate.js` (the startup `importKit(conn, 1, BRAND1_KIT, {mode:'missing'})` call)
- Modify: `engine/scripts/brand1-import.js` (accept `--mode=fields`)
- Test: `engine/test/brand-migrate.test.js`

**Interfaces:**
- Consumes: `validateGroup`, `GROUPS` (Task 1).
- Produces: `importKit(conn, brandId, kit, {dryRun, mode: 'replace'|'missing'|'fields'})`. It returns the same report shape as today, plus `filled: string[]`, the dotted paths it added.
  - `'fields'` deep-merges the stored row under the kit value: a stored value wins wherever it is non-empty. A key is empty when it is `''`, `[]`, absent, or an object whose keys are all empty. Lists are not merged item by item: a non-empty stored list wins whole.
  - It validates the merged value and writes only when it differs from the stored one.

- [ ] **Step 1: Write the failing tests.**
  - `fields mode adds new keys and keeps set values`:
    - Seed brand 1 with a PR2a-shaped `kit:identity` row (no `site`, no `mascot.draw`) whose `end_card` is `'Custom'`.
    - Run `importKit(db, 1, BRAND1_KIT, {mode:'fields'})`.
    - Expected: the row has `site === 'feedmeplzthanks.com'` and `end_card === 'Custom'`, and `filled` includes `'identity.site'`.
  - `fields mode creates missing groups`: `kit:look` absent leads to `kit:look` written.
  - `fields mode is idempotent`: a second run reports `filled: []` and writes nothing. Check that `updated_at` is unchanged.
  - `fields mode never touches another brand`: brand 2's rows are byte-equal before and after.
  - `dry run writes nothing`.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/brand-migrate.test.js`. Expected: FAIL with an unknown mode.
- [ ] **Step 3: Implement** the merge as one recursive function in `brand-kit-write.js`. Switch the startup call in `brand-migrate.js` to `mode:'fields'`.
- [ ] **Step 4: Run** the test and `test/brand-kit-store.test.js`. Expected: PASS.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/brand-kit-write.js engine/lib/brand-migrate.js engine/scripts/brand1-import.js engine/test/brand-migrate.test.js
git commit -m "importKit fields mode backfills new kit fields at start"
```

### Task 3: Brand font widths move into `lib/font-widths.js`

**Files:**
- Modify: `engine/scripts/font-widths.py` (add the two files to `FILES`; `AXES['Onest-Variable.ttf'] = {'wght': 600}`)
- Modify: `engine/lib/font-widths.js` (regenerated, never hand-edited)
- Modify: `engine/lib/brandbook.js`: delete `ADVANCE` and `OTHER`. `emWidth(text, font)` reads `WIDTHS[file]`, where `font` is `'display'` or `'reading'` mapped to the brand 1 file names for now. Task 4 makes that mapping kit-driven.
- Modify: `engine/test/leftover-allow.json`. Delete the `lib/brandbook.js` `€` entry. Raise the `permanent` `font-widths.js` `€` max to the new count.
- Test: `engine/test/font-kit.test.js`

**Interfaces:**
- Produces: `WIDTHS['LilitaOne-Regular.ttf']` and `WIDTHS['Onest-Variable.ttf']`, in the same shape as the other tables. `emWidth(text, font)` keeps its signature in this task.

- [ ] **Step 1: Write the failing test** `emWidth is unchanged after the move`:
  - Before any edit, run a throwaway script that records `emWidth(s, f)` for both fonts over a fixed corpus. The corpus is ASCII 0x20-0x7E, the `OTHER` keys, `'Stop scrolling. Just eat.'` and `'Ünïcödé €5 — “quoted”'`.
  - Paste the numbers into the test as a literal.
  - Assert equality after the move. Also assert that `WIDTHS['LilitaOne-Regular.ttf']` exists.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/font-kit.test.js`. Expected: FAIL on the missing `WIDTHS` entry.
- [ ] **Step 3: Regenerate** `lib/font-widths.js` with `python3 scripts/font-widths.py`, using the command in its header. Then delete the tables from `brandbook.js`. If a regenerated number differs from the old table, stop: check the axis value, and do not change the test literal.
- [ ] **Step 4: Run** `font-kit`, `brand-book`, `leftover` and `prompts-snapshot`. Expected: PASS.
- [ ] **Step 5: Commit.**
```bash
git add engine/scripts/font-widths.py engine/lib/font-widths.js engine/lib/brandbook.js engine/test/font-kit.test.js engine/test/leftover-allow.json
git commit -m "Brand font widths live in font-widths.js"
```

### Task 4: `lib/brandbook.js` reads the kit

**Files:**
- Modify: `engine/lib/brandbook.js` (rewrite; it keeps no FeedMe value)
- Modify (import lines and their uses only):
  - `engine/lib/statics.js` (`BRAND`, `FACE`, `FONTS`, `NAME`, `emWidth`)
  - `engine/lib/text-looks.js` (declare the Lilita One and Onest library faces inline; drop the brandbook import)
  - `engine/lib/hypit-source.js` (`COLOURS`)
  - `engine/lib/pictures.js` (`COLOURS` in `BRAND_LOOK`)
  - `engine/lib/textcheck.js` (`NAME`)
  - `engine/lib/campaigns.js` (`kitText`)
  - `engine/lib/adapt.js` (`asksForKit`, `kitText`)
  - `engine/routes/brand.js` (`book.*`)
- Test: `engine/test/brand-book.test.js`

**Interfaces:**
- Consumes: `look`, `book` and `identity` (Task 1). `brandCtx()`.
- Produces (all in `lib/brandbook.js`, all pure, `ctx` last with default `brandCtx()`):
  - `NEUTRAL_LOOK`: a frozen look used when `ctx.look.colours` is empty. Colours: ground `#FFFFFF`, structure `#111111`, impulse `#2F6BFF`, lift `#F5F5F5`. Fonts: the library `native` face. No logo.
  - `lookOf(ctx) -> {colours, fonts, logo}`: the kit look, or `NEUTRAL_LOOK` per missing part.
  - `colour(nameOrRole, ctx) -> hex`. It throws `KitError('kit:look: colours.<name> missing')` when a name is not in a non-empty palette.
  - `fontsOf(ctx) -> {display:{family, name, file}, reading:{...}, readingBold:{...}}`, the same shape as the old `FONTS`, with `file` as an absolute path under `public/fonts`.
  - `faceOf(ctx) -> {file, url, ink, tongue, ratio, appIcon} | null`, the same shape as the old `FACE`. The URL is built from `look.logo.dir`. It returns `null` without a logo.
  - `nameOf(ctx) -> {everyday, full, site, tagline}`. Each field falls back as follows: `everyday` to `core.name`, `full` to `everyday`, `site` to `''`, `tagline` to `identity.end_card`.
  - `kitText(ctx) -> string`. For brand 1, its output is byte-identical to today. With no `book`, it drops the "(brand book p. …)" parts. With no mascot, it drops the mascot lines. It never contains FeedMe words.
  - `asksForKit(text, ctx) -> boolean`. Its words are the generic regex plus the brand's font families and the mascot name, lowercased and regex-escaped.
  - `emWidth(text, font, ctx)`.
  - `sourceOf(ctx)` and `chaptersOf(ctx)`.
  - `COLOURS`, `FACE`, `FONTS`, `NAME`, `MASCOT`, `CHAPTERS`, `SOURCE` and `TYPE` are removed.

- [ ] **Step 1: Write the failing tests** in `brand-book.test.js`:
  - `kitText for brand 1 is unchanged`: compare against the current output, saved once to `test/fixtures/brand1-kittext.txt` by a script before the edit.
  - `kitText for Test Brand has no FeedMe word`: `findForbidden(kitText(testCtx))` is `[]`, and the output has no `'brand book p.'`.
  - `lookOf({}) is neutral`: `colour('impulse', emptyCtx)` returns `'#2F6BFF'`.
  - `colour throws for a missing name`: `colour('butter', testCtx)` throws `/kit:look: colours\.butter/`.
  - `asksForKit is per brand`: `asksForKit('what about blob?', testCtx)` is false, and `asksForKit('what about blob?', brand1Ctx)` is true.
  - Update the existing tests that read `book.COLOURS`, `book.FACE` and so on, so they call the new functions with the brand 1 context.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/brand-book.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** `brandbook.js`. Update each importer's use site with the smallest change: a module-level constant that held a brand value becomes a call at use time. For example, `statics.js` `BRAND` becomes `brandColours(ctx)`.
- [ ] **Step 4: Run** `brand-book`, `prompts-snapshot` (all 55 files byte-identical), `pictures`, `textcheck`, `font-kit` and `leftover`. Expected: PASS. Lower or delete the `lib/brandbook.js` allow-list entries; they should all reach 0.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/brandbook.js engine/lib/statics.js engine/lib/text-looks.js engine/lib/hypit-source.js engine/lib/pictures.js engine/lib/textcheck.js engine/lib/campaigns.js engine/lib/adapt.js engine/routes/brand.js engine/test/brand-book.test.js engine/test/fixtures/brand1-kittext.txt engine/test/leftover-allow.json
git commit -m "Brand book reads the kit"
```

### Task 5: Logo, book page and drop pages per brand

**Files:**
- Modify: `engine/lib/html.js` (`LOGO`, nav blurbs, the bare `<title>`)
- Modify: `engine/routes/brand.js` (the book page at :551-584 and `/brand/book.json`)
- Modify: `engine/routes/drops.js` (the public drop page)
- Modify: `engine/test/leftover-allow.json`: re-slice the four `public/feedme/face.svg` entries to `import-data`.
- Test: `engine/test/brand-book.test.js`, `engine/test/flow.test.js`

**Interfaces:**
- Consumes: `faceOf`, `fontsOf`, `nameOf`, `chaptersOf`, `sourceOf` (Task 4).
- Produces: `logoUrl(ctx) -> string` in `lib/html.js`. The order is:
  1. Vetto's own `public/brand/logo.*`, as today.
  2. Else `faceOf(ctx)?.appIcon`.
  3. Else `''`, which means no `<img>`.
  - For the unauthenticated bare page, the `<title>` becomes `'Vetto'` (PO decision 3).

- [ ] **Step 1: Write the failing tests.**
  - `book page for a brand without a book`: in Test Brand, `GET /brand/book` returns 200 and contains "no brand book yet", and `findForbidden(body)` is `[]`.
  - `book.json for brand 1 is unchanged`: deep-equal with a fixture captured before the edit.
  - In `flow.test.js`: `drop page of a Test Brand drop uses its brand`. Create a drop under Test Brand, then fetch `/d/:slug` with no session. The body has no FeedMe word and no `/static/feedme/`.
  - The brand 1 drop page assertion at :246 stays as it is.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/brand-book.test.js test/flow.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** The drop page calls `getBrandContext(drop.brand_id)`. It does not call `brandCtx()`.
- [ ] **Step 4: Run** the same tests plus `compression`, `design-system` and `leftover`. Expected: PASS.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/html.js engine/routes/brand.js engine/routes/drops.js engine/test/brand-book.test.js engine/test/flow.test.js engine/test/leftover-allow.json
git commit -m "Logo, brand book page and drop pages read the brand"
```

### Task 6: The mascot from the kit

**Files:**
- Modify:
  - `engine/lib/shots.js` (`MASCOT`, `MASCOT_LOOK`, the motion line at :151)
  - `engine/lib/hypit-source.js` (`MASCOT_LOOK`, the sheet role text, the 'blob-sheet' asset id, the "FeedMe production" and "FeedMe adaptation" SVML comments)
  - `engine/lib/pictures.js` (`BRAND_LOOK` words, `ROLES.frame` and `ROLES.sheet`, the error text, the sheet copy)
  - `engine/lib/production.js` (`ready.sheet`, `checks()` :357-359, the error at :474, `recordPiece` `mascot:'BLOB'` at :1625)
  - `engine/lib/precedents.js` (the `mascot` label)
  - `engine/lib/doctor.js` (the "BLOB reference sheet" check, the "FeedMe Engine doctor" title)
- Create: `engine/test/brand-mascot.test.js`

**Interfaces:**
- Consumes: `identity.mascot` (Task 1), `colour` and `lookOf` (Task 4).
- Produces:
  - `mascotOf(ctx = brandCtx()) -> {name, look, sheet, in_book, shot_look, draw, motion, sheet_role} | null`, in `lib/shots.js`.
  - `sheetPath(ctx) -> string | null`, in `lib/production.js`: `path.join(HYPIT_DIR, 'assets', mascot.sheet)`.
  - `BRAND_LOOK(ctx)` in `lib/pictures.js` becomes a function with the same exported name. Its colour words come from `look.colours[].look`, and "FeedMe's" becomes `` `${core.name}'s` ``. The pictures snapshot is the byte oracle. With no palette, `light` and `branded` fall back to the `native` text.

- [ ] **Step 1: Write the failing tests** in `brand-mascot.test.js`:
  - `no mascot, no mascot anywhere`, in Test Brand:
    - `mascotOf()` is null.
    - `production.checks(piece)` has no mascot item.
    - The `doctor` report has no sheet line.
    - The shot `compose()` output contains neither 'undefined' nor 'mascot'.
    - `findForbidden` over all four is `[]`.
  - `brand 1 mascot unchanged`: `mascotOf(brand1Ctx).name === 'BLOB'`, and the hypit SVML for a fixture production is byte-equal to a capture saved before the edit (`test/fixtures/brand1-svml.txt`).
  - `a renamed mascot flows through`: on a Test Brand copy with `mascot:{name:'Pip', sheet:'pip.png', ...}`, the shot cast check names 'Pip' and `sheetPath` ends in `pip.png`.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/brand-mascot.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** The doctor title becomes "Vetto doctor" (PO decision 3). The `'@feedme'` provider path is re-sliced to PR5 (decision 1).
- [ ] **Step 4: Run** `brand-mascot`, `pictures`, `productions`, `concept-production`, `prompts-production`, `prompts-snapshot` and `leftover`. Expected: PASS. Delete or lower the allow-list entries for these 6 files.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/shots.js engine/lib/hypit-source.js engine/lib/pictures.js engine/lib/production.js engine/lib/precedents.js engine/lib/doctor.js engine/test/brand-mascot.test.js engine/test/fixtures/brand1-svml.txt engine/test/leftover-allow.json
git commit -m "Mascot comes from the kit; none means none"
```

### Task 7: Statics, board and copylint: money, vouchers, mascot and copy

**Files:**
- Modify:
  - `engine/lib/statics.js` (`voucherLine`, `big`, cautions, badge, `blobSheet`/`blobReady`, the section query at :102, the "delivery apps" string at :105, the `FeedMe-${p.id}` file name)
  - `engine/lib/board.js` (`CAPTION_HINT` becomes `CAPTION_HINT(ctx)`; update its callers in `routes/board.js:93,240`)
  - `engine/lib/copylint.js` (the euro money pattern becomes `moneyPattern(ctx.market)`)
  - `engine/routes/statics.js`, `engine/routes/board.js`
- Create: `engine/test/brand-statics.test.js`

**Interfaces:**
- Consumes: `money` and `moneyPattern` (`lib/market.js`); `capabilities.vouchers`; `mascotOf` and `sheetPath` (Task 6); `lookOf`, `fontsOf`, `faceOf`, `nameOf` (Task 4).
- Produces:
  - `voucherLine(v, ctx)` and `mascotReady(ctx)` (renamed from `blobReady`; update its callers).
  - `CAPTION_HINT(ctx)`.
  - Download file names are `${core.name.replace(/\W+/g,'')}-${id}`, which stays `FeedMe-<id>` for brand 1.

- [ ] **Step 1: Write the failing tests:**
  - `brand 1 static HTML unchanged`: byte-equal to a capture saved before the edit, for a fixture static with a €5 voucher and the face ticked.
  - `Test Brand static in USD`: the voucher reads `$5`, `findForbidden(html)` is `[]`, and no mascot option appears.
  - `vouchers off`: `capabilities.vouchers=false` gives no badge and no "voucher" word.
  - `copylint catches a dollar saving for a USD brand`, using its money pattern rule.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/brand-statics.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** The CAPTION_HINT text "15 € off" becomes `money(15, ctx.market)` + " off". For brand 1 that renders "€15 off" (PO decision 4).
- [ ] **Step 4: Run** `brand-statics`, `brand-book`, `board`, `prompts-snapshot` and `leftover`. Expected: PASS.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/statics.js engine/lib/board.js engine/lib/copylint.js engine/routes/statics.js engine/routes/board.js engine/test/brand-statics.test.js engine/test/fixtures/ engine/test/leftover-allow.json
git commit -m "Statics, board and copylint read money, vouchers and mascot from the brand"
```

### Task 8: Name forms, pronunciation and own words

**Files:**
- Modify:
  - `engine/lib/textcheck.js` (`NAME_FORMS` :159, `FULL_NAME`, `COMMON_CAPS`, the message at :231, the proofread prompt at :287 "one FeedMe post")
  - `engine/lib/voice.js` (`PRONOUNCE`)
  - `engine/lib/originality.js` (`OURS`)
- Test: `engine/test/textcheck.test.js`, `engine/test/voice.test.js`, `engine/test/originality.test.js`

**Interfaces:**
- Consumes: `identity.name_forms`, `identity.full_name`, `identity.pronounce`, `words.own_words`, `words.common_caps`.
- Produces (each a function of ctx under the same exported name, with callers updated):
  - `PRONOUNCE(ctx)` returns the object built from the list. `spokenWord(w, ctx)`.
  - `textcheck` builds `NAME_FORMS` and `FULL_NAME` per call. `COMMON_CAPS` is the generic set ∪ `words.common_caps`.
  - `proofreadPrompt(items, ctx)` uses `core.name`.

- [ ] **Step 1: Write the failing tests:**
  - `Test Brand name forms`: a screen text with the Test Brand name spelled wrong is flagged, and the FeedMe spellings are not checked.
  - `brand 1 name check unchanged`: run the existing tests as they are.
  - `pronounce is per brand`: `spokenText('feedme', testCtx)` returns `'feedme'`, and `spokenText('feedme', brand1Ctx)` returns `'Feed Me'`.
  - `own words are per brand`: Test Brand's overlap ignores the brand 1 `OURS` words.
  - `proofreadPrompt for Test Brand` has no FeedMe word, and the brand 1 proofread snapshot is unchanged.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/textcheck.test.js test/voice.test.js test/originality.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** `WORDS_TAG` stays as it is and is re-sliced to PR5.
- [ ] **Step 4: Run** those tests plus `textcheck-proofread`, `prompts-snapshot` and `leftover`. Expected: PASS.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/textcheck.js engine/lib/voice.js engine/lib/originality.js engine/test/textcheck.test.js engine/test/voice.test.js engine/test/originality.test.js engine/test/leftover-allow.json
git commit -m "Name forms, pronunciation and own words per brand"
```

### Task 9: Library copy in lib/

**Files:**
- Modify:
  - `engine/lib/anatomy.js` (:60 "FeedMe runs none")
  - `engine/lib/brandview.js` (SECTIONS ledes, the map labels 'What FeedMe is', 'Only FeedMe', 'BLOB')
  - `engine/lib/campaigns.js` (the merch kind label)
  - `engine/lib/carousel.js` ("FeedMe version", `FeedMe-${id}-slide`)
  - `engine/lib/drops.js`
  - `engine/lib/library.js` (Spyglass hints "For FeedMe:")
  - `engine/lib/adapt.js` (its remaining FeedMe hits)
- Test: `engine/test/brand-summaries.test.js`, `engine/test/brand-lens.test.js` and others. Add one Test Brand case to whichever existing test covers each file. Find it with `grep -l "<module>" test/*.test.js`.

**Interfaces:**
- Consumes: `core.name`, `mascotOf` (Task 6, labels only).
- Produces: no new exports. Each label is built from `ctx` at call time. Download names follow the Task 7 rule.

- [ ] **Step 1: Write the failing test.** One Test Brand case per file asserts that `findForbidden(output)` is `[]` and that the output contains the Test Brand name where the brand 1 output contained FeedMe.
- [ ] **Step 2: Run** each touched test file. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the touched tests, `prompts-snapshot` and `leftover`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "Library copy names the active brand"`, with the files listed above.

### Tasks 10-11: shared rules for route UI copy

- In a handler, read `brandCtx()` once and pass the result down.
- For a page with no session, read the brand from its row, or use 'Vetto' for app-level pages.
- Brand 1 copy stays identical except for the PO decision 4 list.
- Add one Test Brand request per route file. It asserts `findForbidden(body) === []`, and the existing brand 1 tests stay unchanged.
- Re-slice identifier hits to PR5 with exact maxes. Do not rename them.

### Task 10: Route copy, production side

**Files:**
- Modify:
  - `engine/routes/productions.js`, `engine/routes/radar.js` (including the "FeedMe Radar" Shortcut name, which becomes `${core.name} Radar`)
  - `engine/routes/sprints.js`. The default caption at :312 becomes `` `${c.hook}\n\n${nameOf(ctx).everyday}. ${identity.end_card}\n${hashtags}` ``, where `hashtags` is `identity.default_tags.join(' ')`. With no tags, the line is dropped.
  - `engine/routes/units.js` ("EU ads (DSA): name FeedMe as the beneficiary" becomes `core.name`)
  - `engine/routes/pictures.js`, `engine/routes/posting.js`, `engine/routes/ad-video.js`, `engine/routes/batch.js`, `engine/routes/end-clip.js`
- Test: `engine/test/productions.test.js` and the existing route test for each file.

**Interfaces:** Consumes `mascotOf` (6), `nameOf` (4) and `money` (`lib/market.js`).

- [ ] **Step 1: Write the failing tests** (the shared rules above, plus):
  - `productions page hides the mascot box for Test Brand`.
  - `sprints default caption for brand 1 is unchanged`: byte-equal to `` `${hook}\n\nFeed Me. Stop scrolling. Just eat.\n#FeedMe #FoodHumor` ``.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.** The `@feedme` placeholders in `posting.js` become `@${core.slug}` (PO decision 4). The `feedme-${id}.mp4` file names become `${core.slug}-${id}.mp4`, which is the same for brand 1.
- [ ] **Step 4: Run** the touched tests and `leftover`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "Production-side routes name the active brand"`, with the files listed above.

### Task 11: Route copy, brand and app side

**Files:**
- Modify:
  - `engine/routes/brands.js`
  - `engine/routes/campaigns.js` (the euro amounts become `money`; Amsterdam becomes `market.place`)
  - `engine/routes/core.js` (the legal and privacy text at :190-201 becomes "Vetto", PO decision 3)
  - `engine/routes/gates.js` ('FeedMe panel' and "Not FeedMe" use `core.name`)
  - `engine/routes/library.js`, `engine/routes/marketing.js`, `engine/routes/method.js` (`${name}-${p.id}-manifest.json`), `engine/routes/skilltests.js`, `engine/routes/vetto.js`
- Test: the existing route tests, and `engine/test/flow.test.js` for legal.

- [ ] **Step 1: Write the failing tests** (the shared rules, plus):
  - `legal pages with no session` return 200 and contain no FeedMe word.
  - `campaigns page in USD for Test Brand` shows `$` and not `€`.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.** `why_for_feedme` and `feedme_version` stay as they are and are re-sliced to PR5.
- [ ] **Step 4: Run** the touched tests and `leftover`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "Brand-side routes and legal pages name the right owner"`, with the files listed above.

### Task 12: `/r16/data.json` brand block and the `public/` client copy

**Files:**
- Modify: `engine/lib/r16-data.js` (`liveData`)
- Modify:
  - `engine/public/r16/spaces/core.js` (the characters block)
  - `engine/public/r16/r5charts.js` (the topic labels)
  - `engine/public/lens.js` (the `SHORT` map, 'NL')
  - `engine/public/hub.js`, `engine/public/signal.js`, `engine/public/stage.js`, `engine/public/studio.js` (tag 'FeedMe')
  - `engine/public/onboarding.js` (the example placeholders become neutral, PO decision 4)
  - `engine/public/posting.js` (`feedme-${id}.mp4` becomes `${D.brand.slug}-${id}.mp4`)
  - `engine/public/style.css` (the comment)
- Test: the r16 data test (find it with `grep -l liveData test/*.test.js`), `engine/test/brand-lens.test.js` and `engine/test/brand-signal.test.js`

**Interfaces:**
- Produces: `liveData(...)` gains `brand: {name, slug, everyday, territories: [{key, label, short}], characters: [{name, role, look, image}], capabilities}`. The client reads `D.brand.*`, and every client string that named FeedMe uses `D.brand.name`.
  - When a field is missing, the client hides the element. It never uses literal text in its place.
  - Images resolve to `/static/r16/img/${image}`.

- [ ] **Step 1: Write the failing tests:**
  - `data.json has the brand block`: brand 1's `brand.name === 'FeedMe'` and `characters.length === 2`. In Test Brand, `findForbidden(JSON.stringify(data.brand))` is `[]`.
  - `public client files hold no brand 1 word`: let the leftover test do this, with the `public/` entries deleted.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.** Do not change markup structure. The `design-system` test's detector must stay green.
- [ ] **Step 4: Run** the touched tests, `design-system` and `leftover`. Then open `/r16` in the dev preview for brand 1 and Test Brand, and compare the screenshots by eye. Expected: PASS, and brand 1 looks the same.
- [ ] **Step 5: Commit.** `git commit -m "r16 data carries the brand; public client copy reads it"`, with the files listed above.

### Task 13: Allow-list close-out, isolation sweep and PR notes

**Files:**
- Modify: `engine/test/leftover-allow.json`
- Modify: `engine/test/brand-prompts-isolation.test.js` (add a sweep of the non-prompt surfaces)
- Create: `docs/superpowers/plans/2026-11-18-pr2b-pr-notes.md`. This is the PR body source, and it is requested, so it is not a report file.

- [ ] **Step 1: Add the isolation sweep.** In Test Brand, call each of the following and assert `findForbidden(out)` is `[]`:
  - `kitText`, `lookOf`, `/brand/book` and `/brand/book.json`
  - a static's HTML, a picture prompt (`BRAND_LOOK`), the hypit SVML, `compose()` for a shot
  - `proofreadPrompt`, `/r16/data.json`, a drop page, the legal pages
- [ ] **Step 2: Check the allow-list with a script, not by hand:**
  - `node -e` over `leftover-allow.json`: count the entries with `slice === 'PR2b'`. Expected: 0.
  - Print the entries re-sliced to PR5 and `import-data`, with their maxes.
- [ ] **Step 3: Run** the full suite: `cd engine && node --test --import ./test/setup.js 'test/*.test.js'`. Expected: PASS. Re-run any timing failure on its own and record it.
- [ ] **Step 4: Write the PR notes.** Include:
  - the new kit fields and groups
  - the `'fields'` import mode and its rollback
  - the brand 1 UI copy changes (PO decision 4)
  - the re-sliced entries and their totals per slice
  - the follow-ups: `brand_settings` in `SCOPED_TABLES`, a ReDoS check before the kit editor, PR3 assets, PR4 seed and section names, PR5 renames
  - what was not verified: real LLM calls (tests run in demo mode), staging start with the backfill on real data, Hypit renders (only the SVML text is compared), and the visual check of each `public/` page beyond `/r16`
- [ ] **Step 5: Commit.**
```bash
git add engine/test/leftover-allow.json engine/test/brand-prompts-isolation.test.js docs/superpowers/plans/2026-11-18-pr2b-pr-notes.md
git commit -m "PR2b allow-list closed, isolation sweep, PR notes"
```

---

## Decisions for the product owner

Each decision has a recommended default. The plan proceeds with the default unless the PO says otherwise.

1. **Identifier hits stay as they are and move to PR5.** This covers `moreFeedMe`, `undoFeedMe`, `canMoreFeedMe`, `/more-feedme`, `feedme_version`, `why_for_feedme`, `'@feedme'` and `WORDS_TAG`.
   - **Default: re-slice.** Renaming them now changes URLs, JSON keys and a Hypit protocol tag, which is PR5's job.
   - The alternative is to rename them in PR2b, which adds a data migration for the JSON keys.
2. **Where brand 1's logo files live.**
   - **Default: they stay in `public/feedme/`.** The folder is named by `look.logo.dir`, so no URL, stored reference or snapshot changes. The SVG's allow-list entries are re-sliced to `import-data`. Per-brand upload comes with R2 in PR3.
   - The alternative is to move them to `public/brands/<slug>/` now. That changes `/static/feedme/*` URLs, which may be stored in drops or posts, and the `kitText` path in `campaign-channels.txt`, which breaks D3.
3. **"FeedMe Engine" in the legal pages, the doctor and the bare `<title>` becomes "Vetto".**
   - **Default: Vetto.**
   - Note: the legal page URLs are registered with TikTok (D147). The URLs do not change, only the owner name in the text. Confirm that the TikTok app review does not quote the old name.
4. **Brand 1 UI-only wording changes** (not prompts):
   - The onboarding example placeholders lose "Amsterdam" and "student", and become neutral.
   - The `@feedme` placeholders become `@${slug}`, which is identical for brand 1.
   - `CAPTION_HINT` "15 € off" becomes "€15 off". This is the ICU form and matches the rest of the app.
   - The r5charts topic label becomes the territory `short` label.
   - **Default: accept, and list them in the PR notes.**
5. **`lib/db.js` `SEED_RULES`, `BRAND_SECTIONS_ADDED` and the section names with "FeedMe" stay PR4.**
   - **Default: leave them.** They are stored rulebook keys, and a rename needs a data migration and touches the rulebook prompts.
   - PR2b only stops code from depending on the exact name (the `LIKE 'Offer: what only %'` query).
6. **"Make it more FeedMe" button copy.**
   - **Default: "Make it more `${core.name}`".** The route and function names stay as they are (decision 1).
7. **The Branded-video fonts for a new brand.**
   - **Default: such a brand uses the library `native` face until PR3 adds font upload.**
   - The alternative is a `KitError` when `look.fonts` names a file the library does not have. That is louder, but it blocks Branded videos for the brand.
