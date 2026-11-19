# PR6 Brand Creation and Spend Cap Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended), or execute it inline in this session, to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff can create a brand, from a staff page or from a script, and can archive and restore it. Every paid call is stopped at the brand's monthly cap by the one existing cap, `lib/spend.js`. A dev seed script creates brand 2, the AI-news account, with everything the dev deployment needs.

**Architecture:**
- **`lib/brand-create.js`** holds the brand operations: `createBrand`, `archiveBrand` and `restoreBrand`. `createBrand` does the following in one transaction:
  - It validates the slug, the name, the time zone and the cap.
  - It inserts the `brands` row with a bare kit. Bare means no kit rows: the kit store fills defaults, and onboarding asks for the required minimum.
  - It gives the brand an owner, either as a membership for an existing user or as an invitation through #209's `createInvitation`.
- **The cap.** Cap enforcement stays in `spend.guard`, from port-radar. This plan adds no second cap. It adds the following, with tests:
  - The cap boundary.
  - A refusal for archived brands.
  - A lint that every paid-call site calls `guard`.
  - A check that only staff can change a cap.
- **The dev seed.** `scripts/dev-seed-brand2.js` composes `createBrand`, the kit store and the spend and learning setters. It is idempotent.

**Tech Stack:** Node 24 ESM, Express, `node:sqlite`, `node:test`, `Intl`. No new dependency.

**Spec:**
- `/Users/toyesh.chakravorty/Documents/Coding/reelmill/docs/handoff/vetto-goal-brief.md`. This is settled and wins over the other briefs. It covers:
  - Brand 2 is created by a seed script on `vetto-engine-dev`.
  - OpenRouter haiku-5.5. The key is capped at $25, and trend data at $25/month.
  - The account: 3 options a day, the AI label, drafts to the inbox.
  - The order of work: PR6 after the learning jobs.
- `/Users/toyesh.chakravorty/Documents/Coding/reelmill/docs/handoff/viralmanager-multibrand-prompt.md`:
  - D10: the required minimum.
  - D12: the cap is enforced before each paid call.
  - D15: staff create brands.
  - D17: archive.
  - D18: per-brand job limits.
  - D20: data changes.
  - 7.4: the spend-cap boundary unit test and the slug resolver.
  - The PR6 bullets.

## Depends on

Stack this branch on these branches, in this order. Rebase as each merges to `main`.

1. **`claude/port-radar`, including its Task 3.** It provides `lib/spend.js` with `guard`, `limits`, `setLimits`, `status`, `SpendCapError` and `brandMonth`, and the Stage Spend page `routes/spend.js`. Its Task 3 wires `guard` into `ask()`, `kb-pick.pick()`, `pictures.js`, `production.js` and `character-swap.js`. It also adds kit field `content.watch_terms`.
2. **`claude/port-carousel` Task 1.** It provides kit group `hard_rules {ai_people, safety}` and `content.daily_options`.
3. **`claude/learning-jobs`.** It provides `lib/learning/store.js` `setLearning(on)` and the `learning_mode` brand setting.
4. **`claude/pr3-market`.** It provides kit fields v2, `files.characters`, and the per-brand characters folder (Task 13).
5. **`claude/signin-redesign` (PR #209).** It provides `lib/invitations.js` `createInvitation({email, brandId, role, invitedBy})`. If #209 has not merged, Task 1 ships `ownerUserId` only, Task 1's email test is skipped with a reason that names #209, and the PR notes say so.
6. **`2026-11-19-pr3-brand-files.md` (Plan A).** It provides `brandDir('characters', id)`. The seed creates brand 2's characters folder with it.

## Global Constraints

- **One cap.** `lib/spend.js` is the only place that compares spend with a cap. No task adds a cap, a counter or a second check elsewhere. The machine-wide `ENGINE_PRODUCE_MONTHLY_USD` stays as it is.
- **Snapshots (D3).** The 55 files in `engine/test/snapshots/prompts/` stay byte-identical. Never run `UPDATE_SNAPSHOTS=1`.
- **No brand content in runtime code.**
  - No FeedMe, €, Amsterdam or person names in `engine/lib`, `engine/routes` or `engine/scripts`.
  - The brand 2 kit values live in `engine/scripts/dev-brand2-kit.js`, which is a data file like `scripts/brand1-kit.js`. It holds no person names.
  - The leftover check may only go down.
- **Copy.** The staff page uses round 16 classes and passes `test/design-system.test.js`. Messages name no person: say "staff", not a name.
- **Production is never touched.**
  - Nothing goes to production. Never press "Run workflow".
  - The seed refuses to run when `R2_BUCKET` is `vetto-production`. It runs on dev only when Toyesh asks.
  - Posting stays off (`POSTING_MODE "off"`). The seed sends nothing to TikTok.
- **Secrets.** Never read `engine.env` or `*secret*` files. Never print, log or commit secret values. Invitation tokens are printed once to the person running the script, as #209 does, and never logged.
- **Commits.** Stage files by name. Plain messages with no attribution lines. Never push.
- **Commands** (run from the worktree root):
  - one file: `cd engine && node --test --import ./test/setup.js test/<file>.test.js`
  - snapshots: `cd engine && node --test --import ./test/setup.js test/prompts-snapshot.test.js`
  - leftover check: `cd engine && node --test --import ./test/setup.js test/leftover.test.js`
  - full suite: `cd engine && node --test --import ./test/setup.js 'test/*.test.js'`

## Review Focus

1. **A slug that is a reserved first path segment or an existing route.** Examples are `login`, `d`, `static` and `b`. Expected: `createBrand` refuses it with "That address is taken." and no row is written. Owner: Task 1. The test loops over every entry in `NOT_BRAND_PATHS`.
2. **Spend exactly at the cap.** Expected: a text call is refused, and a media call with a planned cost of more than $0 is refused. A media call with `usd = 0` passes, because it adds nothing. A brand at $0.01 under the cap may run text. Owner: Task 4.
3. **An archived brand's background work.** The scheduler already skips archived brands. A job queued before the archive must still not spend. Expected: `guard` throws for an archived brand. Owner: Task 4.
4. **An owner (not staff) posting to `/stage/spend` with a new cap.** Expected: 403, and the cap is unchanged. Owner: Task 4.
5. **The seed run twice, or on a database where brand 2's slug already exists with a different name.** Expected: the second run changes nothing and says "already seeded". A slug held by another brand stops the run with no change. Owner: Task 5.

## Decisions taken in this plan

1. **A bare kit is no kit rows.** `getBrandContext` already fills every group's defaults. `requiredMissing(ctx)` (D10) then lists what onboarding must ask, and `onboarded_at` stays NULL until onboarding ends. No empty `kit:*` rows are written.
2. **The owner is either a user id or an email.** For a user id, the user gets a membership row with role `owner`. For an email, `createInvitation` from #209 sends the invitation. One of the two is required, so a brand never exists without a way in.
3. **Who may create, archive and set caps is staff (`users.role = 'admin'`).** This reuses `requireAdmin` and `requireOwnLogin`. Port-radar already gates `POST /stage/spend` with `requireAdmin`. This plan adds the test that pins it.
4. **`guard` refuses archived brands.** It throws `SpendCapError('archived', 0, 0)`. Its message is "This brand is archived; it does not spend." This keeps one error type for callers that already catch `SpendCapError`.
5. **A new brand's cap is required and above $0.** The default is the column default of $30 (D12). `setLimits` already refuses 0. `createBrand` refuses `capUsd <= 0`.

## Decisions for the product owner

1. **Brand 2's slug and name.** Default: slug `ainews`, name `AI News`. Alternative: the name of the TikTok account it posts drafts to.
2. **Brand 2's monthly cap.** Default: $50, with the trend sub-cap at the default $25. The OpenRouter key's own $25 cap is a second stop outside the engine. Alternative: $25, the same as the OpenRouter key.
3. **Per-brand job concurrency limits (D18).** Default: later, in a follow-up after brand 2 has run a week. Today one machine serves one live brand on dev, and the scheduler already runs brands one after another. Alternative: add a per-brand cap of 1 running production in this PR.
4. **Brand 2's owner on dev.** Default: the seed takes `--owner-email` and sends a #209 invitation. Alternative: `--owner-user <id>` for an existing staff account, with no email.

## Out of this plan

- Per-brand job concurrency limits (PO decision 3).
- Brand deletion. Archive is the only end state (D17).
- Brand-switching UI changes. The existing brand menu lists live memberships through `onboarding.js:55`, which already hides archived brands.
- Moving any file. That is Plan A.

---

## Waves and parallelism

| Wave | Tasks | Notes |
|---|---|---|
| 1 | 1, 4 | Separate files (`lib/brand-create.js` / `lib/spend.js`). |
| 2 | 2, 3 | Both consume Task 1. Separate files. |
| 3 | 5 | The seed consumes Tasks 1 and 4 and every dependency branch. |

**Shared-file watch:**

| File | Tasks | Rule |
|---|---|---|
| `engine/server.js` | 3 | One `app.use` line. |
| `engine/lib/spend.js` | 4 | Only the archived check in `guard`. Nothing else in the file changes. |
| `engine/test/spend-guard.test.js` | 4 | Port-radar Task 3 creates it. Task 4 appends. |

---

### Task 1: Create, archive and restore a brand

**Files:**
- Create: `engine/lib/brand-create.js`
- Test: `engine/test/brand-create.test.js` (new)

**Interfaces:**
- Consumes:
  - `SLUG`, `NOT_BRAND_PATHS` and `ROLES` from `lib/brand.js`
  - `tx`, `one` and `run` from `lib/db.js`
  - `createInvitation` from `lib/invitations.js` (#209)
  - `getBrandContext` and `requiredMissing`
- Produces:
  - `class BrandCreateError extends Error`, with a `field` property (`'slug' | 'name' | 'timezone' | 'cap' | 'owner'`)
  - `createBrand({slug, name, timezone = 'UTC', capUsd = 30, ownerUserId = null, ownerEmail = null, createdBy = null}): {id, slug, invitation: {id, token} | null}`. The rules:
    - `slug` must match `SLUG`, must not be in `NOT_BRAND_PATHS`, and must be unique. The messages are "That address is taken." and "Use lowercase letters, digits and dashes."
    - `name` is trimmed, 1-60 chars.
    - `timezone` is valid under `Intl.DateTimeFormat(undefined, {timeZone})`.
    - `capUsd` is a finite number `> 0`.
    - Exactly one of `ownerUserId` (an existing, live user) or `ownerEmail` is given.
    - All of it, or none of it, happens inside one `tx`.
  - `archiveBrand(id): boolean` sets `archived_at = CURRENT_TIMESTAMP` when it is NULL. It refuses brand 1 with `BrandCreateError('brand', …)`, because brand 1 is the house brand and archiving it is a manual step.
  - `restoreBrand(id): boolean` sets `archived_at = NULL`.

- [ ] **Step 1: Write the failing tests** in `engine/test/brand-create.test.js`:
  - `createBrand makes a brand, a bare kit and an owner membership`. Use `createBrand({slug: 'kitchenco', name: 'Kitchen Co', timezone: 'Europe/Berlin', ownerUserId: u})`. Then:
    - The row exists with `monthly_cap_usd === 30` and `onboarded_at === null`.
    - There are 0 `brand_settings` rows with a key that starts with `kit:`.
    - A membership with role `owner` exists.
    - `requiredMissing(getBrandContext(id)).length > 0`.
  - `createBrand by email makes an owner invitation` (#209): it returns an `invitation.token`, and the `invitations` row has role `owner` and the new `brand_id`.
  - `createBrand refuses every reserved first segment`: for each `p` in `NOT_BRAND_PATHS` matching `SLUG`, it throws `BrandCreateError` with `field === 'slug'`, and the brand count is unchanged.
  - `createBrand refuses a taken slug, a bad slug, an empty name, a bad time zone, a cap of 0 and no owner`: one assertion each, all `BrandCreateError` with the right `field`.
  - `createBrand writes nothing when the owner step fails`: `ownerUserId: 99999` (no such user) leaves no `brands` row.
  - `archiveBrand hides the brand from the scheduler query and restoreBrand brings it back`: `all('SELECT id FROM brands WHERE archived_at IS NULL')` changes as expected.
  - `archiveBrand refuses brand 1`.

- [ ] **Step 2: Run and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/brand-create.test.js`
  Expected: FAIL with `Cannot find module '../lib/brand-create.js'`

- [ ] **Step 3: Write `lib/brand-create.js`** with the Interfaces above. The file header names D15 and D17.

- [ ] **Step 4: Run the tests, and the brand request and scope tests**
  Run: `cd engine && node --test --import ./test/setup.js test/brand-create.test.js test/brand-request.test.js test/brand-scope.test.js`
  Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add engine/lib/brand-create.js engine/test/brand-create.test.js
git commit -m "PR6: create, archive and restore a brand, with a bare kit and an owner"
```

### Task 2: Create a brand from a script

**Files:**
- Create: `engine/scripts/brand-create.js`
- Test: `engine/test/brand-create-script.test.js` (new)

**Interfaces:**
- Consumes: `createBrand`, `archiveBrand` and `restoreBrand` from Task 1, and `brandIdOf(conn, slug)` from `scripts/brand-arg.js`.
- Produces: the CLI, run from `engine/`:
  - `node scripts/brand-create.js --db <file> --slug <s> --name <n> [--timezone <tz>] [--cap <usd>] (--owner-user <id> | --owner-email <e>) [--dry-run]`
  - `node scripts/brand-create.js --db <file> --archive <slug>` and `--restore <slug>`
  - The rules:
    - `--db` is required.
    - `--dry-run` runs `createBrand` inside a transaction that it rolls back, and prints what it would make.
    - The invitation link is printed once, as `/join/<token>`.
    - It exits 1 with the `BrandCreateError` message on bad input.
  - `export async function main(argv, {conn, out}): number`, which returns the exit code, so the test can call it without spawning.

- [ ] **Step 1: Write the failing tests:**
  - `--dry-run prints the brand and writes nothing`.
  - `creates a brand and prints its id`.
  - `--archive then --restore by slug`.
  - `refuses without --db`.
  - `exits 1 with the slug message on a reserved slug`.

- [ ] **Step 2: Run and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/brand-create-script.test.js`
  Expected: FAIL with `Cannot find module`

- [ ] **Step 3: Write the script.** The header comment follows `scripts/brands-migrate.js`: what it does, how to run it, and the undo. The undo is `--archive`. Nothing is ever deleted.

- [ ] **Step 4: Run the tests**
  Run: `cd engine && node --test --import ./test/setup.js test/brand-create-script.test.js`
  Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add engine/scripts/brand-create.js engine/test/brand-create-script.test.js
git commit -m "PR6: brand-create script with dry-run, archive and restore"
```

### Task 3: The staff Brands page

**Files:**
- Create: `engine/routes/staff-brands.js`
- Modify: `engine/server.js` (one `app.use(staffBrands)` next to `admin`)
- Modify: `engine/test/design-baseline.json` only if `design-system.test.js` asks for a new page entry. Add the entry; never loosen an existing one.
- Test: `engine/test/staff-brands.test.js` (new)

**Interfaces:**
- Consumes: Task 1, plus `requireUser`, `requireAdmin` and `requireOwnLogin` from `lib/auth.js`, and `page`, `html` and `flash` from `lib/html.js`.
- Produces:
  - `GET /admin/brands` lists every brand. The columns are slug, name, created, archived, cap, this month's spend from `spend.status(id)`, and owner count. It also has the create form: slug, name, time zone, cap, owner email.
  - `POST /admin/brands` calls `createBrand`, using `createdBy = req.user.id`. On a `BrandCreateError` it re-renders the form with the message next to `field`. On success it shows the invitation link once.
  - `POST /admin/brands/:id/archive` and `POST /admin/brands/:id/restore`.
  - Every route uses `requireUser, requireAdmin, requireOwnLogin`, as `/admin/users` does.

- [ ] **Step 1: Write the failing tests:**
  - `staff see the list and create a brand`: an admin session with an own login POSTs a valid form. The response is 303 or 200, and the brand exists.
  - `a brand owner who is not staff gets 403 on every /admin/brands route`.
  - `a bad slug re-renders with the slug message and creates nothing`.
  - `archive and restore change archived_at`.
  - `the page passes the design lint`: call the existing helper from `design-lint.js` on the GET response body.

- [ ] **Step 2: Run and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/staff-brands.test.js`
  Expected: FAIL (404 on `/admin/brands`)

- [ ] **Step 3: Write the router, using round 16 classes as on `/admin/users`, and mount it**

- [ ] **Step 4: Run the tests and the design system test**
  Run: `cd engine && node --test --import ./test/setup.js test/staff-brands.test.js test/design-system.test.js test/brand-request.test.js`
  Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add engine/routes/staff-brands.js engine/server.js engine/test/staff-brands.test.js <design-baseline.json if changed>
git commit -m "PR6: staff Brands page to create, archive and restore brands"
```

### Task 4: The cap holds for every brand

**Files:**
- Modify: `engine/lib/spend.js` (`guard`: the archived check only)
- Modify: `engine/test/spend-guard.test.js` (append; port-radar Task 3 creates it)
- Test: `engine/test/spend-cap.test.js` (new)

**Interfaces:**
- Consumes: `guard`, `SpendCapError`, `setLimits`, `limits` and `brandMonth` from `lib/spend.js`, and `archiveBrand` from Task 1 (in the test only).
- Produces:
  - `guard` throws `SpendCapError('archived', 0, 0)` when `brands.archived_at` is set for `brandId`, before any spend math.
  - The `SpendCapError` constructor gives kind `'archived'` the message "This brand is archived; it does not spend."
  - `PAID_CALL_SITES`, in `spend-guard.test.js`. It is the list `[{file, fn}]` of every function that calls a paid provider. Build it from `grep -rn "openrouter\|replicate\|fal\|elevenlabs\|treg\|fetch(" engine/lib`, filtered to paid calls. Port-radar Task 3 may already list them; reuse that list if it does.

- [ ] **Step 1: Write the failing tests:**
  - In `spend-cap.test.js`, each with a fresh brand and `generations` rows that bring `brandMonth(id).total` to the stated amount:
    - `spend equal to the cap refuses text`: cap 10, spent 10. `guard('text', 0, id)` throws `SpendCapError`.
    - `spend equal to the cap refuses media with a cost and passes media with none`: `guard('media', 0.01, id)` throws, and `guard('media', 0, id)` does not.
    - `spend a cent under the cap allows text`: spent 9.99. `guard('text', 0, id)` does not throw.
    - `media that would pass the cap is refused`: spent 9, `guard('media', 1.5, id)` throws.
    - `an archived brand is refused even with no cap`: `setLimits(id, {cap: null})`, then `archiveBrand(id)`. `guard('text', 0, id)` throws with `kind === 'archived'`.
    - `two brands do not share a cap`: brand A over its cap, brand B under. `guard('text', 0, B)` passes.
    - `an owner who is not staff cannot change the cap`: POST `/stage/spend` as an owner gives 403, and `limits(id).cap` is unchanged.
  - In `spend-guard.test.js`, `every paid call site calls spend.guard`: for each entry in `PAID_CALL_SITES`, the function's source text (read the file and slice from `function <fn>` to the next top-level `function`) contains `guard(`. The failure lists the site.

- [ ] **Step 2: Run and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/spend-cap.test.js test/spend-guard.test.js`
  Expected: FAIL on the archived test. Every other test is expected to pass on port-radar. If one fails, that is a port-radar bug: fix it in `spend.js` and name it in the PR notes.

- [ ] **Step 3: Add the archived check to `guard`**, as one `one('SELECT archived_at FROM brands WHERE id = ?', brandId)` before `brandMonth`.

- [ ] **Step 4: Run the tests, the spend page tests and the snapshots**
  Run: `cd engine && node --test --import ./test/setup.js test/spend-cap.test.js test/spend-guard.test.js test/spend.test.js test/spend-page.test.js test/prompts-snapshot.test.js`
  Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add engine/lib/spend.js engine/test/spend-cap.test.js engine/test/spend-guard.test.js
git commit -m "PR6: the one spend cap refuses archived brands; boundary, per-brand and staff-only tests"
```

### Task 5: The dev seed for brand 2

**Files:**
- Create: `engine/scripts/dev-seed-brand2.js`
- Create: `engine/scripts/dev-brand2-kit.js` (data only, like `scripts/brand1-kit.js`)
- Test: `engine/test/dev-seed-brand2.test.js` (new)

**Interfaces:**
- Consumes:
  - `createBrand` (Task 1)
  - `importKit(conn, id, kit, {mode: 'missing'})` from `lib/brand-kit-store.js`
  - `setLimits` from `lib/spend.js`
  - `setLearning(true)` from `lib/learning/store.js`, called inside `withBrand`
  - `brandDir('characters', id)` (Plan A)
  - `requiredMissing` and `getBrandContext`
- Produces:
  - `dev-brand2-kit.js` exports `BRAND2 = {slug: 'ainews', name: 'AI News', timezone: 'UTC', capUsd: 50}` (PO decisions 1 and 2) and `BRAND2_KIT`. `BRAND2_KIT` holds:
    - Every field `requiredMissing` names for a bare kit, filled with plain AI-news values.
    - `content.watch_terms`: 5-10 terms, each 2-60 chars, about AI models, AI tools and AI research.
    - `content.daily_options: 3`.
    - `hard_rules: {ai_people: 'when_asked', safety: [up to 10 short rules: no claims about real people's private lives, no financial advice, label AI-made images]}`.
    - `files.characters: ''`, so brand 2 uses its own folder.
    - `identity.mascot.name: ''`.
  - `dev-seed-brand2.js`, run from `engine/`:
    - `node scripts/dev-seed-brand2.js --db <file> (--owner-email <e> | --owner-user <id>) [--dry-run]`
    - `export async function main(argv, {conn, out}): number`
    - The steps:
      1. It refuses when `process.env.R2_BUCKET === 'vetto-production'`, or when `--db` is missing.
      2. If a brand with `BRAND2.slug` exists and its name is `BRAND2.name`, it continues with that id. If the slug exists with another name, it stops with exit 1 and makes no change.
      3. Otherwise it runs `createBrand`.
      4. It runs `importKit` in `'missing'` mode.
      5. It runs `setLimits(id, {cap: BRAND2.capUsd})`.
      6. It runs `setLearning(true)` inside `withBrand`.
      7. It runs `brandDir('characters', id)`.
      8. It sets `onboarded_at` when `requiredMissing` is empty, so the dev account skips onboarding.
      9. It prints one line per step that changed something, or "already seeded".

- [ ] **Step 1: Write the failing tests:**
  - `seeds brand 2 with kit, cap, learning and a characters folder`. After `main([...'--owner-user', u])`:
    - `getBrandContext(id).content.daily_options === 3`.
    - `watch_terms.length >= 5`.
    - `hard_rules.ai_people === 'when_asked'`.
    - `limits(id).cap === 50`.
    - `withBrand(b, learningOn) === true`.
    - `fs.existsSync(brandDir('characters', id))`.
    - `requiredMissing(ctx)` is `[]`.
    - `onboarded_at` is not null.
    - Brand 1's kit rows are unchanged (deep-equal before and after).
  - `the seed is idempotent`: a second run returns 0, prints "already seeded" and changes no row (compare a dump of `brands`, `brand_settings` and `memberships`).
  - `dry-run writes nothing`.
  - `stops when the slug belongs to another brand`: insert `ainews` named "Other". It exits 1, and `brand_settings` is unchanged.
  - `refuses on the production bucket`: with `process.env.R2_BUCKET = 'vetto-production'` it exits 1 before opening the database. Restore the env in `finally`.
  - `the kit file holds no brand 1 words`: run the forbidden list from `test/brand1-words.js` over `JSON.stringify(BRAND2_KIT)`. There are no hits.
  - `brand 2 prompts do not change brand 1 snapshots`: run `test/prompts-snapshot.test.js` in Step 4 (no new assertion).

- [ ] **Step 2: Run and confirm they fail**
  Run: `cd engine && node --test --import ./test/setup.js test/dev-seed-brand2.test.js`
  Expected: FAIL with `Cannot find module '../scripts/dev-seed-brand2.js'`

- [ ] **Step 3: Write `dev-brand2-kit.js` and `dev-seed-brand2.js`.** The script header comment says the following:
  - It is for dev.
  - It must never run on production.
  - The undo is `node scripts/brand-create.js --db <file> --archive ainews`.

- [ ] **Step 4: Run the tests, the snapshots, the leftover check and the full suite**
  Run: `cd engine && node --test --import ./test/setup.js test/dev-seed-brand2.test.js test/prompts-snapshot.test.js test/leftover.test.js`, then the full suite.
  Expected: PASS, and `git diff --stat engine/test/snapshots` is empty

- [ ] **Step 5: Commit**
```bash
git add engine/scripts/dev-seed-brand2.js engine/scripts/dev-brand2-kit.js engine/test/dev-seed-brand2.test.js
git commit -m "PR6: dev seed for brand 2 (AI news): kit, daily options, hard rules, cap, learning mode, own characters folder"
```

## Not verified by this plan

- Running the seed on `vetto-engine-dev`. That happens only when Toyesh asks, after the dependency branches are deployed there.
- The invitation email on dev. It depends on #209 and `EMAIL_API_KEY` being set on dev.
