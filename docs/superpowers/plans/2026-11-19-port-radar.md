# Port radar: trend radar, idea lineage and per-brand spend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended), or execute it inline in this session, to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port Reel Mill's daily treg TikTok trend search into Lens, rank it by outperformance, feed it into vetto's existing save pipeline and In focus. Then put one per-brand spend cap over every model and treg call, and show it in Stage.

**Architecture:**
- The new `engine/lib/trends.js` holds the treg client, the parser, the score and the three per-brand tables. A new Lens page, `/radar/trends`, lists the ranked videos. Save goes through the existing `addItem()`, so analysis, Ideas and In focus work unchanged.
- `engine/lib/spend.js` grows a per-brand month view and a `guard(kind)` that every model call site calls first. A new Stage page, `/stage/spend`, shows the month and edits the caps.
- Search terms live in the brand kit (`content.watch_terms`). Region comes from `market.country`. Nothing brand-specific goes in code.

**Tech Stack:** Node 24 ESM, Express, `node:sqlite`, `node:test`. There are no new dependencies.

**Spec:**
- `/Users/toyesh.chakravorty/Documents/Coding/reelmill/docs/handoff/vetto-goal-brief.md`, section 5, rows "Trend radar", "Idea backlog" and "Spend". This brief is settled and wins over the other briefs.
- Port sources. Reel Mill is a read-only reference.
  - `reelmill/worker/lib/trends.ts`
  - `reelmill/worker/radar.ts`
  - `reelmill/worker/lib/cost.ts`
  - `reelmill/worker/lib/db.ts:75-110`
  - `reelmill/migrations/0004_trends.sql`
  - `reelmill/docs/DECISIONS.md`, D138-D140

## Global Constraints

- Work only in `.claude/worktrees/port-radar` (branch `claude/port-radar`). Never edit `/Users/toyesh.chakravorty/Documents/Coding/reelmill`.
- **Multi-brand.**
  - Every new table has an explicit `brand_id INTEGER NOT NULL REFERENCES brands(id)` and is listed in `lib/brand.js` `BRAND_TABLES`.
  - Every SQL literal that touches a scoped table names `brand_id`, or carries `/* every brand */` (checked by `test/brand-scope.test.js`).
  - Brand values come only through `brandCtx()` / `getBrandContext`, and are validated in `lib/brand-kit.js`.
- **Nothing brand-specific in code.** `test/leftover.test.js` stays green: no FeedMe, no €, no Amsterdam, and no person names outside brand 1's kit. Test fixtures for terms use neutral words such as `'desk setup'`.
- **Prompt snapshots** in `engine/test/snapshots/prompts` stay byte-identical. No task in this plan changes prompt text.
- **UI** follows the Round 16 kit: `engine/public/r16`, `ARHITECTURA-REBRAND.md` and `test/design-system.test.js`. New pages reuse the existing `page`/`pageHead`/`flash` helpers and classes. They add no new CSS file.
- **treg.**
  - The tool is `tikhub.tiktok.search.videos`.
  - The cost ceiling per call is `X-Treg-Route-Max-Cost: 0.01`. The trend sub-cap is **$25/month**, with 20 videos per term and at most 10 terms.
  - The token is `TREG_TOKEN`, from the environment only. Never log it, print it or commit it.
  - Tests never call the network. Every treg function takes a `fetcher` argument.
- **Models.** Text uses `client.js ask()` (the dev model is OpenRouter `anthropic/claude-haiku-5.5`; that switch is not in this plan). Images use flux-3-image-klein. There are no video models. The OpenRouter key cap is $25/month.
- Never post to TikTok. Nothing in this plan posts, and nothing goes to production.
- **Commands.**
  - One file: `cd engine && node --test --import ./test/setup.js test/<file>.test.js`
  - Full suite: `cd engine && node --test --import ./test/setup.js 'test/*.test.js'`
- **Tests** import `./as-feedme.js` and use a temp `ENGINE_DATA_DIR` and `createApp()`. They log in with `uid=1&password=test-password-only`. Follow `test/lens-focus.test.js` and `test/spend.test.js`.

## Review Focus

1. **A treg error or a cap hit halfway through a scan.** The terms scanned so far stay stored, a failed call still records its cost, and the scan stops with a reason. This matches Reel Mill `radar.ts`, where `scanAccount` rechecks before each term. Task 4 test `scan stops at the trend cap mid-run and keeps paid rows`.
2. **The same video appears from two terms, or again on the next day.** There is one `trend_videos` row, one new snapshot per scan, and the score uses the latest snapshot. Task 4 test `same video from two terms is one row`.
3. **Unpriced model calls.** The haiku-5.5 and OpenRouter ids are not in `trace.PRICES` and give `cost_usd` null today. A brand that spends only on such calls must still reach its cap. Task 2 test `unpriced calls count at the highest known rate`.
4. **One brand's spend never blocks another brand.** Task 2 test `brand 2 spend does not block brand 1`.
5. **Saving a trend twice, or saving a video that is already a save**, restores or reuses the existing save. It never creates a duplicate and never starts a second analysis. Task 5 test `saving a trend twice keeps one save`.

## Decisions taken in this plan

- **Ideas means vetto's saves (`radar_items`).** The lineage is a new nullable column `radar_items.source`. Its values:
  - `'manual'` for the UI form
  - `'api'` for the Shortcut bearer route
  - `'library'` (`library-adapt.js`)
  - `'study'` (`brands.js`)
  - `'trend:<tiktok id>'` for the trend radar
  - Old rows stay `null`, and `ideas.sourceOf` keeps showing what it shows today for them.
- **Search terms live in the existing `content` kit group** as `content.watch_terms` (a list of max 10 short texts, 2-60 chars). There is no new group, because a new group changes the "15 stored groups" count in `brand-kit.test.js` and the brand 1 import. Region is `market.country`.
- **Spend is per brand on top of the machine-wide cap.**
  - The per-brand cap is the existing `brands.monthly_cap_usd`, which nothing enforces today.
  - `ENGINE_PRODUCE_MONTHLY_USD` stays as a second, machine-wide media ceiling.
  - Warn share and sub-caps are per-brand `brand_settings` keys, `spend_warn_share` and `spend_subcaps`. They are not new columns.
- **Text calls count.** Today `lib/spend.js` counts only media (productions, builds, picture jobs, swaps). The brand month now adds `generations.cost_usd` and `trend_scans.cost_usd`.
- **`trace.cost()` prefers the provider's reported `usage.cost`** when it is a finite number. OpenRouter reports one. It falls back to `PRICES`.
- **The kb-pick guard throws the same `SpendCapError`.** The caller already catches pick failures and falls back to word matching, so a capped brand degrades and does not break.
- **Trend Save is manual** (PO decision 1). The daily scan only fills the radar.
- **In focus** ranks by `outperformance × look-alikes` only when at least one candidate save has a radar score above 0. Otherwise the current rule is unchanged. No pinning was found in `lib/radar-focus.js`. The dashboard pins in `routes/dashboards.js` are not touched.

## Decisions for the product owner

Each decision has a recommended default. The plan proceeds with the default unless the PO says otherwise.

1. **Save trends by hand or automatically.**
   - **Default: by hand.** The radar ranks, and the person picks Save. Each save starts a paid analysis, so automatic saves would spend money without a person deciding.
   - The alternative is to auto-save the top 3 per day, behind a brand setting.
2. **Brand caps.**
   - **Default:** a brand with `monthly_cap_usd` null or 0 gets no per-brand block (only the machine-wide media cap), with a warning on `/stage/spend`.
   - The seed for the dev brand sets `monthly_cap_usd = 50` (about $25 text and $25 trend data).
3. **Warn level.**
   - **Default: 80 % of the cap.** It is shown on `/stage/spend` and as a flash on blocked actions. There is no email.
4. **How to count unpriced model calls.**
   - **Default: at the highest known per-token rate in `trace.PRICES`, with the call count shown.** This over-counts on purpose, so a cap is never silently passed.
   - The alternative is to add the haiku-5.5 and OpenRouter prices to `PRICES`. Someone must look these up; nobody may guess them. Once they are added, the fallback rarely fires.
5. **Who may change caps.**
   - **Default: `requireAdmin`** until PR4 adds the Owner role. Then it switches to owner-only.
6. **Keep the machine-wide `ENGINE_PRODUCE_MONTHLY_USD` cap.**
   - **Default: keep it** as a safety ceiling across brands.
   - The alternative is to remove it once every brand has a cap.

## Out of scope

- The OpenRouter switch in `client.js`. Another plan or PR owns it. This plan only reads `usage.cost` if it is present.
- Flux image calls from the carousel port. That plan must call `spend.guard('media', usd)` and register its cost with `spend.countAlso`. See Risks.
- Auto-remix of trends, trend-to-post copy, and any posting.
- Instagram or other platforms. Only TikTok search is in scope.
- Changes to the ledger itself (`lib/ledger.js`, PR #214).

## Waves and parallelism

| Wave | Tasks | Why they can run together |
|---|---|---|
| 1 | 1, 2 | Task 1 touches `lib/trends.js`, `lib/brand.js`, `lib/spaces.js`, `lib/brand-kit.js` and `lib/doctor.js`. Task 2 touches `lib/spend.js`, `lib/trace.js`, `lib/pictures.js` and `lib/character-swap.js`. The two sets are disjoint. |
| 2 | 3, 4 | Task 3 wires the guard into `client.js`, `kb-pick.js`, `pictures.js`, `production.js` and `character-swap.js`. Task 4 touches `lib/trends.js` and `lib/scheduler.js`. The sets are disjoint. Both consume Task 2's `guard`. |
| 3 | 5, 8 | Task 5 touches `routes/radar.js`, `lib/ideas.js`, `lib/db.js`, `lib/library-adapt.js` and `lib/brands.js`. Task 8 touches the new `routes/spend.js`, `lib/html.js`, `lib/space-pages.js` and `server.js`. The sets are disjoint. |
| 4 | 6 | Task 6 touches `routes/trends.js` (new), `lib/html.js` (`RADAR_TABS`), `lib/space-pages.js` and `server.js`. It runs after Task 8 because both edit those three files. |
| 5 | 7 | Task 7 touches `lib/radar-focus.js` and `routes/radar.js` (the focus card line). It runs after Task 5, which also edits `routes/radar.js`. |
| 6 | 9 | Ledger hook. Drop it if PR #214 is not merged. |

**Shared-file watch inside this plan:**
- `lib/html.js`, `lib/space-pages.js` and `server.js` are touched by Tasks 6 and 8, so run them one after the other.
- `routes/radar.js` is touched by Tasks 5 and 7.
- `lib/pictures.js` and `lib/character-swap.js` are touched by Tasks 2 (the `countAlso` brand filter) and 3 (the guard).
- `lib/trends.js` is created in Task 1 and extended in Task 4.

## Shared files

These are files this plan touches outside its own new files (`lib/trends.js`, `routes/trends.js`, `routes/spend.js` and their tests). The controller sequences them against the other parallel plans.

| File | Task | What changes | Likely clash |
|---|---|---|---|
| `engine/lib/brand.js` | 1 | 3 entries added to `BRAND_TABLES` | carousel+judge, publishing, learning (any new table) |
| `engine/lib/spaces.js` | 1 | the 3 trend tables in `lens` | the same as above |
| `engine/lib/brand-kit.js` | 1 | `content.watch_terms` | PR3 market (the `market` group), carousel |
| `engine/lib/doctor.js` | 1 | the `TREG_TOKEN` ENV row | publishing (TikTok keys) |
| `engine/lib/spend.js` | 2 | `brandMonth`, `limits`, `status`, `guard`, `SpendCapError`; `countAlso` fns take `brandId` | carousel (image costs) |
| `engine/lib/trace.js` | 2 | `cost()` prefers `usage.cost`; `unpricedRate()` | **#214 ledger** (adds a ledger call in `record()`) |
| `engine/lib/pictures.js` | 2, 3 | the brand filter in its `countAlso` fn; `guard('media')` | **#214** (repaint ledger event), carousel |
| `engine/lib/character-swap.js` | 2, 3 | the brand filter in its `countAlso` fn; `guard('media')` | none known |
| `engine/lib/production.js` | 3 | `guard('media')` in `canSpend` | **#214**, carousel |
| `engine/lib/claude/client.js` | 3 | `guard('text')` before fetch | **OpenRouter switch**, carousel+judge |
| `engine/lib/kb-pick.js` | 3 | `guard('text')` before fetch | OpenRouter switch |
| `engine/lib/scheduler.js` | 4 | a daily trend scan in `brandWork` | learning jobs, publishing |
| `engine/routes/radar.js` | 5, 7 | `addItem` exported with `source`; the focus card line | **#214**, learning |
| `engine/lib/ideas.js` | 5 | `sourceOf` shows "Trend radar" | learning |
| `engine/lib/db.js` | 5 | `addColumn('radar_items','source','TEXT')` | everyone who adds columns |
| `engine/lib/library-adapt.js` | 5 | the insert sets `source='library'` | none known |
| `engine/lib/brands.js` | 5 | the study insert sets `source='study'` | PR3 market |
| `engine/lib/html.js` | 6, 8 | the "Trends" tab in `RADAR_TABS`; the "Spend" tab in `STAGE_TABS` | publishing (Stage tabs), carousel |
| `engine/lib/space-pages.js` | 6, 8 | `PAGES`/`TYPES` for `/radar/trends` and `/stage/spend` | everyone who adds pages |
| `engine/server.js` | 6, 8 | mount `trendsRouter` and `spendRouter` | everyone who adds routers |
| `engine/lib/radar-focus.js` | 7 | the new ranking | learning |
| `engine/test/design-baseline.json` | 6, 8 | possibly, if the design test counts pages | everyone who adds pages |
| `engine/scripts/` dev brand seed (if it exists) | 1 | `content.watch_terms` and `monthly_cap_usd` for brand 2 | PR3 market |

---

### Task 1: Trend parsing, score, treg client, tables and the kit field

**Files:**
- Create: `engine/lib/trends.js`
- Modify:
  - `engine/lib/brand.js` (`BRAND_TABLES`)
  - `engine/lib/spaces.js` (`BY_SPACE.lens`)
  - `engine/lib/brand-kit.js` (`content` group: `watch_terms`)
  - `engine/lib/doctor.js` (ENV list)
- Test:
  - `engine/test/trends.test.js` (new)
  - `engine/test/brand-kit.test.js`
  - `engine/test/brand-migrate.test.js`
  - `engine/test/spaces.test.js`

**Interfaces:**
- Produces (from `lib/trends.js`):
  - Constants:
    - `TREND_TOOL = 'tikhub.tiktok.search.videos'`
    - `TREND_PER_TERM = 20`
    - `MAX_WATCH_TERMS = 10`
    - `HALF_LIFE_DAYS = 7`
    - `MIN_FOLLOWERS = 1000`
    - Port these from `reelmill/worker/lib/trends.ts`.
  - `parseSearch(json) -> TrendVideo[]`. It reads `data.search_item_list[].aweme_info`, skips ads and dedupes by id. Port `trends.ts parseSearch`.
    - `TrendVideo` = `{id, author, followers, desc, hashtags: string[], music, duration, created_at, share_url, region, plays, likes, comments, shares, saves}`.
  - `outperformance(v, nowSec) -> number`. It returns `0` when `!v.plays`. Otherwise it returns `v.plays / Math.max(v.followers, MIN_FOLLOWERS) * 0.5 ** (ageDays / HALF_LIFE_DAYS)`, where `ageDays = max(0, nowSec - v.created_at) / 86400`.
  - `cleanTerms(list) -> string[]`. It trims, dedupes case-insensitively, keeps 2-60 chars and at most 10.
  - `searchTrend({token, term, region, idempotencyKey}, fetcher = fetch) -> Promise<{videos, costUsd, callId}>`.
    - URL: `${process.env.TREG_BASE_URL || 'https://treg.to'}/call/${TREND_TOOL}?keyword=…&count=20&sort_type=0&region=…`.
    - Headers: `X-Treg-Token`, `Idempotency-Key` and `X-Treg-Route-Max-Cost: '0.01'`.
    - `costUsd = Number(X-Treg-Cost-Micro header) / 1e6`. A missing header gives `0`.
    - `callId` comes from `X-Treg-Call-Id`.
    - On a non-2xx response it throws `TregError {status, costUsd, callId, message}`. The message never contains the token.
  - `enabled() -> boolean`, which is true when `TREG_TOKEN` is set.
  - `ensureTables(db)` creates the tables:
    - `trend_videos(brand_id, id TEXT, author, followers, desc, hashtags TEXT /*json*/, music, duration, created_at INTEGER, share_url, region, first_term, first_seen INTEGER, PRIMARY KEY(brand_id, id))`
    - `trend_snapshots(brand_id, video_id, plays, likes, comments, shares, saves, followers, taken_at INTEGER)`
    - `trend_scans(id INTEGER PK, brand_id, term, trigger, tool, call_id, videos INTEGER, cost_usd REAL, ok INTEGER, error TEXT, created_at INTEGER)`
    - Port the columns from `reelmill/migrations/0004_trends.sql`. Every table has `brand_id INTEGER NOT NULL REFERENCES brands(id)`, following the `tiktok-store.js` pattern.
  - `content.watch_terms`: `list(max 10)` of text 2-60. The default is `[]`.
  - The `doctor` ENV row is `['TREG_TOKEN', 'keys', 'Trend radar search (treg)']`.

- [ ] **Step 1: Write the failing tests** in `test/trends.test.js`.
  - `parseSearch keeps videos and skips ads`: a fixture with 3 items, where one has `is_ads: true` and one repeats an id, gives 2 videos with the fields above.
    - Build the fixture in the test file from the field names in `reelmill/worker/lib/trends.ts`. The fixture uses neutral text.
  - `outperformance`:
    - `{plays: 0}` gives `0`.
    - `{plays: 10000, followers: 10, created_at: now}` gives `10` (the floor 1000 applies).
    - The same video 7 days old gives `5`.
  - `cleanTerms`: `[' Desk Setup ', 'desk setup', 'x', 'a'.repeat(61), ...12 more]` gives `['Desk Setup', ...]`, with length ≤ 10 and no `'x'`.
  - `searchTrend sends the token header and reads cost`:
    - The fake fetcher records the request and returns 200 with the header `X-Treg-Cost-Micro: 4000`.
    - Expected: `costUsd === 0.004`, and the URL contains `region=NL&count=20`. Pass the region in the call; it is not a brand value.
  - `searchTrend error carries cost and hides the token`: a 402 response with the cost header throws `TregError`. Its `costUsd > 0`, and `!String(err).includes('tok-secret')`.
  - In `brand-kit.test.js`: `content.watch_terms validates`. A 61-char term throws `/kit:content: watch_terms/`. 11 terms throw. A missing key gives `[]`.
  - `brand-migrate.test.js` already fails on any table that is missing from `BRAND_TABLES`. The `spaces` test already fails on a table that has no space. These two tests prove the registration.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/trends.test.js test/brand-kit.test.js`. Expected: FAIL, because `lib/trends.js` does not exist.
- [ ] **Step 3: Implement** `lib/trends.js`. Call `ensureTables` where the other per-brand stores create theirs (follow `tiktok-store.js`). Add the 3 names to `BRAND_TABLES` and to `BY_SPACE.lens`. Add `watch_terms` to the `content` SCHEMA entry with the existing `list`/`text` helpers. Add the doctor row.
- [ ] **Step 4: Run** the same command, then `test/brand-migrate.test.js`, `test/brand-scope.test.js`, `test/spaces.test.js`, `test/brand1-import.test.js`, `test/leftover.test.js` and `test/prompts-snapshot.test.js`. Expected: PASS with no snapshot diff.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/trends.js engine/lib/brand.js engine/lib/spaces.js engine/lib/brand-kit.js engine/lib/doctor.js engine/test/trends.test.js engine/test/brand-kit.test.js
git commit -m "Trend radar core: treg search, outperformance score, per-brand tables, kit watch terms"
```

### Task 2: Per-brand spend month, limits and guard

**Files:**
- Modify:
  - `engine/lib/spend.js`
  - `engine/lib/trace.js` (`cost`, and a new `unpricedRate`)
  - `engine/lib/pictures.js:56-63` (the `countAlso` fn takes `brandId`)
  - `engine/lib/character-swap.js` (the `countAlso` fn takes `brandId`)
- Test: `engine/test/spend.test.js`

**Interfaces:**
- Consumes: the `trend_scans` table (Task 1). The test may create it through `trends.ensureTables`.
- Produces (from `lib/spend.js`):
  - `brandMonth(brandId = B(), monthKey = month()) -> {total, parts: {text, media, trend}, unpriced: {calls, usd}}`.
    - `text` = `SUM(cost_usd)` from `generations` for that brand and month, plus `unpriced.usd`.
    - `unpriced.usd` = the sum of `(input_tokens, output_tokens)` × `trace.unpricedRate()` over the rows where `cost_usd IS NULL`. Use the token columns the `generations` table already has.
    - `media` = today's sources (productions, `spent_builds`, and every `countAlso` fn called with `(monthKey, brandId)`), filtered by `brand_id`.
    - `trend` = `SUM(cost_usd)` from `trend_scans` for that brand and month.
  - `limits(brandId = B()) -> {cap: number|null, warnShare: number, subcaps: {trend: number}}`.
    - `cap` comes from `brands.monthly_cap_usd`. Null or 0 means no brand cap.
    - `warnShare` comes from the `brand_settings` key `spend_warn_share` (default `0.8`).
    - `subcaps` comes from the `brand_settings` key `spend_subcaps`, as JSON (default `{trend: 25}`).
  - `setLimits(brandId, {cap, warnShare, subcaps})`. It validates `cap` ≥ 0 or null, `warnShare` in `(0, 1]`, and each subcap ≥ 0. It throws `RangeError` otherwise.
  - `status(brandId = B()) -> {level: 'ok'|'warn'|'over', month, limits, sub: {trend: {spent, cap, level}}}`.
  - `class SpendCapError extends Error { kind, spent, cap }`. The message is: `` `Spend cap reached for this brand: $${spent.toFixed(2)} of $${cap.toFixed(2)} this month. Raise it in Stage → Spend.` `` For a sub-cap it names the sub-cap instead: `"Trend data cap reached: $… of $… this month. Raise it in Stage → Spend."`
  - `guard(kind: 'text'|'media'|'trend', usd = 0, brandId = B())`. It returns nothing, or throws `SpendCapError`.
    - `text` blocks when `total ≥ cap`.
    - `media` blocks when `total + usd > cap`.
    - `trend` blocks on the brand cap, and also when `parts.trend ≥ subcaps.trend`.
    - When `cap` is null, only the trend sub-cap applies.
  - The existing `month()`, `keep()`, `countAlso()` and `mayBeCharged` keep their signatures. `countAlso` fns gain a second argument `brandId`. When it is undefined, they keep the machine-wide total for `production.monthSpent()`.
- Produces (from `lib/trace.js`):
  - `cost(model, usage)` returns `usage.cost` when `Number.isFinite(usage?.cost)`. Otherwise it uses today's `PRICES` path.
  - `unpricedRate() -> {input, output}` is the highest per-token input rate and the highest output rate in `PRICES`.

- [ ] **Step 1: Write the failing tests** in `test/spend.test.js`. Seed rows directly with SQL that names `brand_id`.
  - `brand month adds text, media and trend`:
    - Brand 1 has generations at 0.40 and 0.10, one `spent_builds` row at 1.00 and one `trend_scans` row at 0.02.
    - Expected: `parts` = `{text: 0.5, media: 1, trend: 0.02}` and `total` = 1.52 (compare with a 1e-9 tolerance).
  - `unpriced calls count at the highest known rate`:
    - One generation with `cost_usd NULL`, 1000 input tokens and 1000 output tokens.
    - Expected: `unpriced.calls === 1` and `unpriced.usd === 1000*unpricedRate().input + 1000*unpricedRate().output`.
  - `guard blocks text at the cap with a clear message`:
    - `setLimits(1, {cap: 1})` with spend 1.00.
    - Expected: `guard('text')` throws `SpendCapError` matching `/\$1\.00 of \$1\.00.*Stage → Spend/`.
  - `media guard counts the planned cost`: cap 1, spent 0.90. `guard('media', 0.05)` passes. `guard('media', 0.2)` throws.
  - `trend sub-cap blocks trend only`: `subcaps.trend = 0.01`, with trend spend 0.01. `guard('trend')` throws `/Trend data cap/`. `guard('text')` passes.
  - `brand 2 spend does not block brand 1`: brand 2 spent 100 against cap 1, brand 1 spent 0 against cap 1. `guard('text', 0, 1)` passes.
  - `no cap means no brand block`: with `cap: null`, `guard('media', 999)` passes.
  - `status levels`: with cap 10 and warnShare 0.8, spend 7.9 gives `'ok'`, 8 gives `'warn'` and 10 gives `'over'`.
  - `setLimits rejects bad values`: `warnShare: 0` and `cap: -1` both throw `RangeError`.
  - `cost prefers the provider's usage.cost`: `trace.cost('any/model', {cost: 0.0123})` gives `0.0123`.
  - The existing `spend.test.js` tests for the machine-wide cap stay unchanged and must still pass.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/spend.test.js`. Expected: FAIL, because `brandMonth` is not a function.
- [ ] **Step 3: Implement** in `lib/spend.js` and `lib/trace.js`. Port the levels from `reelmill/worker/lib/cost.ts` `monthStatus` (ok/warn/over_cap) and the UNION idea from `reelmill/worker/lib/db.ts:75-110`. Give the existing `countAlso` fns in `pictures.js` and `character-swap.js` an optional `brandId` that adds `AND brand_id = ?`.
- [ ] **Step 4: Run** the same command, then `test/brand-scope.test.js`, `test/pictures*.test.js` and `test/character-swap*.test.js` (if present). Expected: PASS.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/spend.js engine/lib/trace.js engine/lib/pictures.js engine/lib/character-swap.js engine/test/spend.test.js
git commit -m "Per-brand spend month, limits, status and guard over text, media and trend costs"
```

### Task 3: Guard every model call

**Files:**
- Modify:
  - `engine/lib/claude/client.js` (`ask`, after `needKit(brandCtx())` and before `fetch`)
  - `engine/lib/kb-pick.js` (`pick`, before `fetch`)
  - `engine/lib/pictures.js:~301` (next to the machine-wide cap check)
  - `engine/lib/production.js:474-478` (`canSpend`)
  - `engine/lib/character-swap.js:326-331` (`canSpend`)
- Test: `engine/test/spend-guard.test.js` (new)

**Interfaces:**
- Consumes: `spend.guard`, `spend.setLimits` and `SpendCapError` (Task 2).
- Produces:
  - `ask()` throws `SpendCapError` before any network call when the brand is over its cap. `kb-pick.pick()` does the same.
  - The `canSpend` paths in production and character-swap return the existing "blocked" shape with the guard's message as the reason. Read each `canSpend` and keep its return shape.
  - `pictures` refuses a new job with the guard's message.
  - Routes that already catch errors from `ask()` show the message through their existing flash path. This task adds no new route code.

- [ ] **Step 1: Write the failing tests** in `test/spend-guard.test.js`.
  - Stub `globalThis.fetch` to count calls and fail the test if it is called.
  - `ask is blocked before fetch when over cap`: `setLimits(1, {cap: 0.01})` and seed a 0.02 generation. `await assert.rejects(ask('hi', {task: 't'}), SpendCapError)`, and the fetch count is `0`.
  - `kb-pick is blocked and the caller falls back`: the same setup. Call the public function that uses `pick` (find it with `grep -rn "kb-pick" engine/lib`). It returns its word-match result, and the fetch count is `0`.
  - `production canSpend reports the brand cap`: brand cap 0.01, spent 0.02. `canSpend(...)` gives the blocked shape, and its reason matches `/Stage → Spend/`.
  - `character-swap canSpend reports the brand cap`: the same as above.
  - `under the cap nothing changes`: with cap 100, `ask` reaches the stubbed fetch once.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/spend-guard.test.js`. Expected: FAIL, because fetch is called.
- [ ] **Step 3: Implement** one `spend.guard(...)` line per site: `'text'` in `ask` and `pick`, and `'media'` with the planned USD in the other three. Keep the machine-wide check where it is.
- [ ] **Step 4: Run** the full suite: `cd engine && node --test --import ./test/setup.js 'test/*.test.js'`.
  - Expected: PASS. Brand 1 in tests has `monthly_cap_usd` null, so it is not blocked.
  - If a test seeds costly generations and sets a cap, give that test a higher cap. Do not weaken the guard.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/claude/client.js engine/lib/kb-pick.js engine/lib/pictures.js engine/lib/production.js engine/lib/character-swap.js engine/test/spend-guard.test.js
git commit -m "Every model call checks the brand spend cap first"
```

### Task 4: Scan, ranked radar and the daily schedule

**Files:**
- Modify:
  - `engine/lib/trends.js`
  - `engine/lib/scheduler.js` (`brandWork`)
- Test: `engine/test/trends.test.js`

**Interfaces:**
- Consumes:
  - `searchTrend`, `cleanTerms`, `outperformance` and the tables (Task 1)
  - `spend.guard('trend')` and `SpendCapError` (Task 2)
  - `brandCtx().content.watch_terms` and `brandCtx().market.country`
- Produces:
  - `scan(trigger: 'daily'|'manual', fetcher = fetch) -> Promise<{terms, videos, costUsd, stopped: null|'cap'|'no_token'|'no_terms', errors: string[]}>`.
    - It runs for `B()`.
    - It calls `spend.guard('trend')` before each term. When the guard throws, it stops with `'cap'`.
    - Each term inserts a `trend_scans` row, whether it succeeded or failed (it records `costUsd` from a `TregError` too).
    - It upserts `trend_videos`, keeping `first_term` and `first_seen`, and updates `followers`.
    - It inserts one `trend_snapshots` row per video.
    - The `Idempotency-Key` is `` `trend:${brandId}:${utcDay}:${trigger}:${term}` ``.
    - Port the loop from `reelmill/worker/radar.ts` `scanAccount`.
  - `radar({nowSec = now, limit = 100} = {}) -> RadarRow[]`.
    - It returns the brand's videos first seen in the last 30 days, with the latest snapshot each, sorted by `score` descending.
    - `RadarRow = {...TrendVideo, term, score, saved: boolean}`. `saved` is true when a `radar_items` row for this brand has `source = 'trend:'+id`, or its url contains `/video/<id>`.
  - `scoresFor(tiktokIds: string[], nowSec = now) -> Map<string, number>`. It returns the latest-snapshot outperformance for each id this brand has.
  - `lastScan() -> {created_at, costUsd, videos} | null`. It returns the brand's latest scan day, summed.
  - Scheduler: in `brandWork`, when `trends.enabled()`, the kit's `watch_terms` is non-empty and `bget('last_trend_scan_day') !== utcDay`, it first sets `bset('last_trend_scan_day', utcDay)` and then awaits `trends.scan('daily')`. Setting the day first means a crash cannot cause a paid re-run on the same day. Errors are logged without the token.

- [ ] **Step 1: Write the failing tests** in `test/trends.test.js`. Use a fake fetcher that returns fixture JSON per term, and `process.env.TREG_TOKEN = 'tok-secret'`. Set the kit terms through `saveKitGroup(1, 'content', {...current, watch_terms: [...]})`.
  - `scan stores videos, snapshots and one scan row per term`: 2 terms give 2 `trend_scans` rows for brand 1, and the `trend_videos` count equals the unique ids.
  - `same video from two terms is one row`: both terms return id `'7300000000000000001'`. That gives 1 `trend_videos` row and 2 snapshots. `radar()` lists it once.
  - `scan stops at the trend cap mid-run and keeps paid rows`:
    - Set `subcaps.trend = 0.004`, with each call costing 0.004.
    - Expected: `stopped === 'cap'`, one `trend_scans` row, and the first term's videos are stored.
  - `failed call still records its cost`: the fetcher returns 500 with cost header 1000 for term 2. That gives a `trend_scans` row with `ok=0` and `cost_usd=0.001`, and `errors.length === 1`.
  - `scan needs a token and terms`: with no `TREG_TOKEN`, `stopped === 'no_token'` and the fetcher is not called. Empty terms give `'no_terms'`.
  - `radar ranks by outperformance and marks saved`: two videos with known plays, followers and age come back in score order. After inserting a `radar_items` row with `source='trend:<id>'`, `saved === true`.
  - `radar is per brand`: brand 2's trend rows do not appear in brand 1's `radar()`.
  - `daily scan runs once per day`: call `tick(now, deps)` twice on the same UTC day. `tick` already takes `deps`; pass the fake trend fetcher as `deps.trendFetch` and thread it from `tick` to `brandWork(now, deps)`. The fetch count is the term count, not twice that.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/trends.test.js`. Expected: FAIL, because `scan` is not a function.
- [ ] **Step 3: Implement** `scan`, `radar`, `scoresFor` and `lastScan`, and add the scheduler step. Every SQL statement names `brand_id`.
- [ ] **Step 4: Run** the same command, then `test/brand-scope.test.js` and `test/scheduler-tiktok.test.js`. Expected: PASS.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/trends.js engine/lib/scheduler.js engine/test/trends.test.js
git commit -m "Trend scan per brand with cap checks, ranked radar, daily schedule"
```

### Task 5: Idea lineage and the shared save path

**Files:**
- Modify:
  - `engine/lib/db.js` (`addColumn('radar_items', 'source', 'TEXT')`, in the existing addColumn block)
  - `engine/routes/radar.js` (`addItem`: export it and add a `source` parameter; the callers at :84 and :248)
  - `engine/lib/library-adapt.js:52`
  - `engine/lib/brands.js:93`
  - `engine/lib/ideas.js` (`sourceOf`)
- Test: `engine/test/idea-source.test.js` (new)

**Interfaces:**
- Produces:
  - `export function addItem({url, territory, mechanism, why, signal, source}, userId) -> {id, created: boolean}`.
    - Keep the current return value if it already has another shape. Read it first and only add `source`.
    - On a new row it stores `source` (default `'manual'`).
    - On a dedupe hit it does not overwrite an existing non-null `source`. It does not start a second `analyzeRadar` when the row was already analysed. Keep today's restore-archived behaviour.
  - The `/api/radar` caller passes `source: 'api'`. `POST /radar` passes `'manual'`. `library-adapt` inserts `'library'`. `brands.js` inserts `'study'`.
  - `ideas.sourceOf(i)`: when `i.source?.startsWith('trend:')`, it returns `'Trend radar · ' + day`. In all other cases the output is unchanged.

- [ ] **Step 1: Write the failing tests** in `test/idea-source.test.js`.
  - `manual save stores source manual`: POST `/radar` with a TikTok url. The row has `source === 'manual'`.
  - `api save stores source api`: the bearer `/api/radar` route (follow the existing api test for the token setup) gives `'api'`.
  - `trend save stores lineage`: `addItem({url:'https://www.tiktok.com/@x/video/7300000000000000001', why:'desk setup · 12.0×', source:'trend:7300000000000000001'}, 1)` gives `source === 'trend:7300000000000000001'`.
  - `saving a trend twice keeps one save`:
    - Call the same `addItem` twice. That gives 1 row for brand 1 with that url.
    - The `analyzeRadar` spawn count is 1. Stub `jobs.spawn` the way the existing radar tests do, or count `radar_items` analysis status.
  - `old rows keep their label`: a row with `source NULL` gives today's `sourceOf` string. Snapshot it before the change.
  - `sourceOf shows Trend radar`.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/idea-source.test.js`. Expected: FAIL, because there is no column `source`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command, then `test/lens*.test.js`, `test/ideas*.test.js`, `test/radar*.test.js` and `test/brand-scope.test.js`. Expected: PASS.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/db.js engine/routes/radar.js engine/lib/library-adapt.js engine/lib/brands.js engine/lib/ideas.js engine/test/idea-source.test.js
git commit -m "Ideas carry their source: manual, api, library, study or trend"
```

### Task 6: The Lens Trends page

**Files:**
- Create: `engine/routes/trends.js`
- Modify:
  - `engine/lib/html.js` (`RADAR_TABS`: add `['/radar/trends', 'Trends']` after the saves tab)
  - `engine/lib/space-pages.js` (`PAGES` and `TYPES`: `/radar/trends` is type `C`, like the other Lens list pages; check the neighbours)
  - `engine/server.js:93` (mount `trendsRouter`)
- Test: `engine/test/trends-page.test.js` (new)

**Interfaces:**
- Consumes:
  - `trends.radar`, `trends.scan`, `trends.lastScan`, `trends.enabled` and `cleanTerms` (Tasks 1 and 4)
  - `spend.status` (Task 2)
  - `addItem` (Task 5)
  - `saveKitGroup` from `lib/brand-kit-store.js` or the module that owns it
- Produces these routes. All need login, and all are scoped to the current brand.
  - `GET /radar/trends` shows:
    - the table (rank, author, description cut to 120 chars, plays, followers, age, score as `12.0×`, term, and a Save button or a "Saved" label)
    - the terms form
    - "Scan now"
    - the last scan (time, videos, cost)
    - the trend sub-cap line (`$x of $25 this month`)
    - When `!enabled()`, it shows "Trend search is off: TREG_TOKEN is not set" and hides Scan. When there are no terms, it shows an empty state that points at the terms form.
  - `POST /radar/trends/terms` (body `terms`, one per line) calls `cleanTerms`, then `saveKitGroup(B(), 'content', {...current, watch_terms})`, then redirects with a flash.
  - `POST /radar/trends/scan` calls `await scan('manual')` and redirects with a flash. The flash names videos and cost, or the stop reason. For `'cap'` it shows the `SpendCapError` message.
  - `POST /radar/trends/save` (body `id`) loads the video for this brand (404 if it is not this brand's). It then calls `addItem({url: share_url || \`https://www.tiktok.com/@${author}/video/${id}\`, why: \`${term} · ${score.toFixed(1)}× outperformance\`, signal: 'trend', source: 'trend:'+id}, userId)` and redirects with a flash. The `signal` value must be one `addItem` accepts; read its whitelist first and use the closest existing value if `'trend'` is not in it.

- [ ] **Step 1: Write the failing tests** in `test/trends-page.test.js`. Use `createApp()`, log in, seed trend rows directly, and stub the fetcher through `process.env.TREG_BASE_URL` pointing to a local `http.createServer` that serves the fixture.
  - `trends tab is on Lens`: `GET /radar` HTML contains `href="/radar/trends"`.
  - `page lists videos in score order`: two seeded videos. The higher score appears first in the HTML.
  - `save creates one idea with lineage`: POST save twice for the same id. That gives 1 `radar_items` row with `source='trend:<id>'`, and the page then shows "Saved".
  - `save of another brand's video is 404`.
  - `terms form writes the kit and rejects junk`: post `"desk setup\nx\ndesk setup"`. The kit's `content.watch_terms` deep-equals `['desk setup']`.
  - `scan shows the cap message`: with the trend sub-cap at 0, POST scan and follow the redirect. The flash matches `/Trend data cap reached/`.
  - `page without token says so`: delete `TREG_TOKEN`. The HTML contains `TREG_TOKEN is not set` and has no scan button.
  - The page passes `test/design-system.test.js` and `test/page-types.test.js`.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/trends-page.test.js`. Expected: FAIL with 404.
- [ ] **Step 3: Implement.** Build the page with the same helpers as `routes/radar.js` (`page`, `pageHead`, `flash`, `html`) and the Round 16 table and button classes already used in Lens. Escape all text from treg. It is web content, so treat it as data and never as HTML.
- [ ] **Step 4: Run** the same command, then `test/design-system.test.js`, `test/page-types.test.js`, `test/leftover.test.js` and the full suite. Expected: PASS. If `design-baseline.json` counts pages, update it in this commit with its own generator script.
- [ ] **Step 5: Commit.**
```bash
git add engine/routes/trends.js engine/lib/html.js engine/lib/space-pages.js engine/server.js engine/test/trends-page.test.js
git commit -m "Lens Trends page: ranked radar, save to ideas, watch terms, scan now"
```

### Task 7: In focus ranks by outperformance × look-alikes

**Files:**
- Modify:
  - `engine/lib/radar-focus.js` (`pick`)
  - `engine/routes/radar.js:116-144` (`focusBlock`: one line under the card when ranked by radar)
- Test: `engine/test/lens-focus.test.js`

**Interfaces:**
- Consumes: `trends.scoresFor` (Task 4).
- Produces: `pick(list = recent(), {scores} = {}) -> {save, seen, why: 'radar'|'lookalikes'}`.
  - For each done save, `tiktokId = url.match(/\/(video|photo)\/(\d+)/)?.[2]`.
  - `scores` defaults to `trends.scoresFor(ids)`. The test can inject it.
  - When any candidate has a score above 0:
    - `n` = the size of its `hook_type` group from the same `patterns.group(...)` call as today, with a minimum of 1.
    - Rank by `score × n`, then by `hasPicture`, then newest first.
    - `seen` describes the chosen save's group, as today. `why = 'radar'`.
  - Otherwise the current behaviour is unchanged, with `why = 'lookalikes'`.
  - `focusBlock` adds `"Ranked by trend outperformance × look-alikes"` when `why === 'radar'`. This is UI copy and does not go in a prompt.

- [ ] **Step 1: Write the failing tests** in `lens-focus.test.js`.
  - `radar score lifts a save over a bigger group`:
    - Save A is in a group of 3 with score 1. Save B is alone (n=1) with score 5. Inject `scores` = `Map([[idA,1],[idB,5]])`.
    - Expected: `pick(list, {scores}).save.id === B` and `why === 'radar'`.
  - `look-alikes still count`: A is in a group of 3 with score 2, and B is alone with score 5. Expected: A wins (6 > 5).
  - `no radar data keeps the old pick`: with an empty Map, the result deep-equals today's result for the same fixture. Reuse the existing test fixtures. `why === 'lookalikes'`.
  - `focus card says why`: GET `/radar` with a seeded trend snapshot that matches a save shows the line.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/lens-focus.test.js`. Expected: FAIL, because `why` is undefined.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command and `test/radar*.test.js`. Expected: PASS.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/radar-focus.js engine/routes/radar.js engine/test/lens-focus.test.js
git commit -m "In focus ranks by trend outperformance times look-alikes when radar data exists"
```

### Task 8: The Stage Spend page

**Files:**
- Create: `engine/routes/spend.js`
- Modify:
  - `engine/lib/html.js` (`STAGE_TABS`: add `['/stage/spend', 'Spend']` last)
  - `engine/lib/space-pages.js` (`/stage/spend`, type `B`, like `/stage/store`)
  - `engine/server.js:93` (mount `spendRouter`)
- Test: `engine/test/spend-page.test.js` (new)

**Interfaces:**
- Consumes:
  - `spend.status`, `spend.brandMonth`, `spend.limits` and `spend.setLimits` (Task 2)
  - `trace.summary()` (cost by task; read its signature and filter to `B()`)
  - `requireAdmin` from `lib/auth.js`
- Produces:
  - `GET /stage/spend` (login) shows:
    - the month total against the cap, with the level shown as text (`OK` / `Near the cap` / `Over the cap`) and not by colour alone
    - the parts: text, media, trend
    - the trend sub-cap
    - the unpriced call count, with the note "counted at the highest known rate"
    - cost by task for this month
    - "No brand cap set" when `cap` is null
  - `POST /stage/spend` (`requireAdmin`) takes the body `cap`, `warn_percent` and `trend_cap`. It calls `setLimits(B(), {cap, warnShare: warn_percent/100, subcaps: {trend: trend_cap}})`, so the cap is written to `brands.monthly_cap_usd` for `B()` only. A `RangeError` shows as a flash with a 400. Success redirects with a flash.

- [ ] **Step 1: Write the failing tests** in `test/spend-page.test.js`.
  - `spend tab is on Stage`: `GET /stage/store` contains `href="/stage/spend"`.
  - `page shows month, cap and parts`: seed brand 1 spend 1.52 (as in Task 2) and set cap 10. The HTML contains `$1.52`, `$10.00`, `Trend data` and `$25.00`.
  - `page shows level in words`: at spend 9 against cap 10, the HTML contains `Near the cap`.
  - `admin can change caps for this brand only`:
    - POST `cap=50&warn_percent=80&trend_cap=25`.
    - Expected: `limits(1).cap === 50`, and brand 2's `monthly_cap_usd` is unchanged.
  - `bad values are refused`: `warn_percent=0` gives 400 with a flash, and the stored limits are unchanged.
  - `non-admin cannot change caps`: follow how existing `requireAdmin` tests make a non-admin session. If no such test helper exists, assert the route uses `requireAdmin` through the 403 on a session without the admin flag.
  - The page passes `test/design-system.test.js` and `test/page-types.test.js`.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/spend-page.test.js`. Expected: FAIL with 404.
- [ ] **Step 3: Implement.** Use the `routes/marketing.js` Stage page pattern.
- [ ] **Step 4: Run** the same command, then `test/design-system.test.js`, `test/page-types.test.js` and the full suite. Expected: PASS.
- [ ] **Step 5: Commit.**
```bash
git add engine/routes/spend.js engine/lib/html.js engine/lib/space-pages.js engine/server.js engine/test/spend-page.test.js
git commit -m "Stage Spend page: brand month against cap, trend sub-cap, cap form"
```

### Task 9 (drop if PR #214 is not merged): Ledger cost events for trend scans and images

**Gate:** Run `test -f engine/lib/ledger.js`. If the file does not exist on this branch's base, skip this task and say so in the PR notes. #214 already writes `cost/generation` from `trace.record()`, so `ask()` and kb-pick are covered there. Do not add a second event for them.

**Files:**
- Modify:
  - `engine/lib/trends.js` (`scan`, after each `trend_scans` insert)
  - `engine/lib/pictures.js` (when a picture job is marked done with a cost; only if #214 does not already record it, so check its `change/repaint` event first)
- Test: `engine/test/trends.test.js`

**Interfaces:**
- Consumes: `ledger.record({userId, vetto}, {kind, action, subject, payload, dedupeKey})` from #214. It never throws.
- Produces:
  - `ledger.record({vetto: true}, {kind: 'cost', action: 'trend_scan', subject: {type: 'trend_scan', id}, dedupeKey: \`trend_scans:${id}\`, payload: {task: 'trend_scan', usd, term, tool: TREND_TOOL, videos, ok}})`.
  - For images: `{kind: 'cost', action: 'image', subject: {type: 'picture_job', id}, dedupeKey: \`picture_jobs:${id}\`, payload: {task: 'image', usd, model}}`.
  - Check #214's `REQUIRED` map for the `cost/*` keys. Today only `'cost/generation': ['task']` is listed. If unknown actions are refused, add `'cost/trend_scan'` and `'cost/image'` with `['task']` in `lib/ledger.js`, and list `lib/ledger.js` as a shared file.

- [ ] **Step 1: Write the failing test** `scan writes one cost event per term`. After a 2-term scan, the ledger table has 2 rows with `kind='cost'` and `action='trend_scan'` for brand 1. A second identical `ledger.record` with the same `dedupeKey` adds none.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/trends.test.js`. Expected: FAIL with 0 rows.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command, then `test/ledger*.test.js` and the full suite. Expected: PASS.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/trends.js engine/lib/pictures.js engine/test/trends.test.js
git commit -m "Ledger cost events for trend scans and images"
```

## Risks

- **Model prices.** `anthropic/claude-haiku-5.5` and the OpenRouter ids are not in `trace.PRICES`. Until someone adds real prices (looked up, not guessed), text spend counts at the highest known rate (PO decision 4). OpenRouter's `usage.cost` removes this, once the OpenRouter switch lands.
- **The treg response shape and price are not checked live.** The parser is a port of Reel Mill's, which ran against the real tool. The first real scan must be checked by hand on a dev brand with one term.
- **The carousel+judge plan adds flux image calls.** Unless that plan calls `spend.guard('media', usd)` and registers a `countAlso` source that takes `brandId`, those calls escape the brand cap.
- **#214 overlap.** `trace.js`, `pictures.js`, `production.js` and `routes/radar.js` are edited by both plans. Merge #214 first, or rebase this branch on it.
- **The guard in `ask()` may trip existing tests** that seed generations and set a brand cap. Task 3 Step 4 runs the full suite to catch this.
- **The dev brand must have `watch_terms` and `monthly_cap_usd` set,** or the radar stays empty and spend is uncapped per brand.

## What this plan could not check

- The live treg response for `tikhub.tiktok.search.videos`, and its real price per call.
- The real price of haiku-5.5 through OpenRouter, and whether OpenRouter's `usage.cost` is present on every response.
- Whether PR #214's `REQUIRED` map accepts new `cost/*` actions without a change.
- Whether the "pinning" in the brief means something other than the dashboard pins. Nothing in `lib/radar-focus.js` pins.
