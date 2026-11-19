# PR2a Brand Context and Market Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended), or execute it inline in this session, to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every prompt the engine builds reads its brand values (name, market, words, offer, people, capabilities) from one typed, validated, frozen brand context. Brand 1 (FeedMe) is imported into that context, so its prompts stay byte-identical. A second brand (Test Brand, and later the AI-news creator account) gets prompts with no FeedMe left in them.

**Architecture:** The kit data is stored as one JSON row per group in `brand_settings` under namespaced keys (`kit:<group>`). Each group has a hand-written validator. `getBrandContext(brandId)` joins those rows with the `brands` columns into a deep-frozen object. Prompt builders take an optional `ctx` that defaults to `brandCtx()`, which is the context of the brand in the existing AsyncLocalStorage (`B()`). Callers do not change, and when no brand is active the call throws, so there is never a silent FeedMe fallback. Pure helpers in `lib/market.js` do money, "today" and language from the market group.

**Tech Stack:** Node 24 (CI) ESM, Express, `node:sqlite`, `node:test`, `Intl` (NumberFormat, DateTimeFormat, DisplayNames, Locale). No new dependency.

**Spec:**
- `/Users/toyesh.chakravorty/Documents/Coding/reelmill/docs/handoff/viralmanager-multibrand-prompt.md`, sections 2, 3, 4.0-4.5, 4.9, 6, 7.2 item 1, 7.3, 8, 11.1. These are D3 (snapshots byte-identical) and D10 (the required minimum).
- `/Users/toyesh.chakravorty/Documents/Coding/reelmill/docs/handoff/vetto-goal-brief.md`, sections 3-4. Brand kits and capabilities: tracked_links, downloads_goal, vouchers and `native_share`. The work is split by area, with prompts and market first.

## Global Constraints

- **Dependencies and validation.**
  - Add no new dependency. Validators are hand-written, and every text field has a length limit.
  - Unknown keys in a stored kit group are rejected. They are not dropped.
- **Snapshots (D3).**
  - For brand 1, every file in `engine/test/snapshots/prompts/` stays byte-identical, except `exports.txt`. The `exports.txt` diff is limited to the 6 lines named in Task 6 and needs PO approval (see Decisions).
  - `UPDATE_SNAPSHOTS=1` is never run except to apply that approved `exports.txt` diff. Any other snapshot change is a bug.
- **Brand context.**
  - No prompt builder may fall back to FeedMe text when no brand context is active. `brandCtx()` throws `NoBrand` (from `lib/brand-context.js`).
  - The forbidden word list exists in exactly one file: `engine/test/brand1-words.js`.
- **Secrets, commits and deploys.**
  - Never print, log or commit secrets.
  - Commit messages have no attribution lines.
  - Commit only when Toyesh asks. Nothing goes to production. Toyesh approves the merge.
- **Data changes (D20).** Every data change comes with a rollback. The brand 1 import has `--dry-run`, and its rollback deletes only `kit:*` rows.
- **Commands** (run from the worktree root):
  - one file: `cd engine && node --test --import ./test/setup.js test/<file>.test.js`
  - full suite: `cd engine && node --test --import ./test/setup.js 'test/*.test.js'`

## Review Focus

1. **ICU differences between Node versions.** Brand 1 money must render `€5`, `€7.5` and `€1,500` with locale `en-NL`. Local Node 26 does this, but CI runs Node 24, and a different ICU would change snapshot bytes. Task 2 pins these exact strings in `test/market.test.js`, so a mismatch fails there first and the snapshot does not fail later without a clear cause.
2. **A broken stored kit row**, from a hand edit or an older import. The expected behaviour is that `getBrandContext` throws an error naming the brand and the group (`kit:offer: vouchers.amounts[1] must be a number`). It must not return a half-filled context, and prompts must not quietly use defaults. The test for this is in Task 3.
3. **A brand without capabilities** (AI-news: no vouchers, no app, no downloads). The expected behaviour is that no voucher, download, App Store or drop sentence appears at all. There must be no "€undefined" and no empty list such as "vouchers: ." The isolation test (Task 13) runs Test Brand with vouchers on. Tasks 6, 8 and 10 each add one case with `capabilities.vouchers=false` and assert that the word "voucher" is absent.
4. **A single approver, or none.** "When Tess asks" vs "When Tess or Theo ask", and "a team of one". Task 6 and Task 8 test the one-name case.
5. **A builder called outside a brand** (a script that forgets `--brand`, or a background job). The expected behaviour is a `NoBrand` throw that names the builder, not a FeedMe prompt. The test is in Task 6 (`ask()` outside `withBrand` rejects).

## Decisions taken in this plan (justified; no PO input needed)

- **Storage (open point 11.1).**
  - Kit groups are stored as `brand_settings` rows with keys `kit:market`, `kit:identity`, `kit:words`, `kit:offer`, `kit:audience`, `kit:content`, `kit:goal`, `kit:links`, `kit:store`, `kit:ads`, `kit:characters`, `kit:people` and `kit:capabilities`. Each value is JSON, validated by the group's schema on write and on read.
  - The **core** group is not stored in a kit row. It comes from the `brands` columns: id, slug, name, status from `archived_at`, `monthly_cap_usd`. `market.timezone` is read from `brands.timezone`, which stays its only source.
  - Why not typed columns: there are about 60 nested fields, and every change would need a migration.
  - Why not `brand_rules`: rows there flow into `brandText()`, proposals and versions, so kit data would leak into the rulebook.
  - The Voice brain row stays in `brand_rules` and is only *read* by the D10 check.
- **Two existing patterns conflict.** Onboarding writes unprefixed `brand_settings` keys (`link`, `logo`, `headline`, `niche`, `audience`), and `BRAND_SETTING_KEYS` uses plain names too. This plan uses the `kit:` prefix so a key prefix query can list, export and roll back kit rows. Onboarding keys are not migrated in PR2a.
- **No cache.** A prompt build reads at most 13 small rows by primary key, which is negligible next to an LLM call. A cache would need invalidation on save, so we skip it.
- **How ctx reaches builders.**
  - Each builder takes `ctx = brandCtx()` as an optional trailing option (`opts.ctx`), or as a last parameter where the builder has no options object.
  - Brand-valued constants in prompt modules become functions of ctx with the *same exported name* (`VOUCHERS(ctx)`, `BRANDING_HINT(ctx)`, `BRAND_CODES(ctx)`, `RULEBOOK(ctx)`, `ANCHOR_SPEC(ctx)`, `AD_VOUCHERS(ctx)`). Their outside callers are updated in the same task.
  - `lib/client.js` `ask()` builds `system` from `SYSTEM(brandCtx())` at call time.
- **Phrase fields.** Brand 1 phrases that cannot be built from a generic field get one explicit kit field each (table in Task 1), with an AI-news example value. The implementer must not add a literal. If a phrase needs a new field, the implementer adds it to the schema with a description and an example, and lists it in the PR body.

## Out of PR2a (PR2b and later)

- **Identity and brandbook (PR2b):**
  - palette, fonts, logos, `SEED_RULES` and `BRAND_SECTIONS_ADDED` in `lib/db.js`
  - `lib/pictures.js` (colours, BLOB look) and `lib/shots.js` `MASCOT`
  - `lib/textcheck.js` `NAME_FORMS`
  - the brandbook `kitText` feeding radar-adapt
  - The kit's `identity` group exists now only for the phrases prompts need.
- **Accounts and characters:**
  - `lib/tiktok-ads.js` `ACCOUNT`, the links `TARGETS`, and `lib/store-page.js` consumers
  - The `links`, `store`, `ads` and `characters` groups are validated and imported now but have no consumer yet.
- **Goals and dashboards:** `lib/downloads.js` `GOAL`, `lib/next.js`, the hub tags. `goal` and `capabilities` are imported; only prompts read them.
- **The `creative/` split (D11):** the playbook, the marketing-skills context, and `ENGINE_CREATIVE_DIR` content per brand.
- **Column renames and the server clock:** `budget_eur` and other money columns, and `db.js today()` (the server clock). PR2a moves only the prompt-facing "today" to the brand time zone.
- **PR5 renames:** `moreFeedMe`, the JSON keys `feedme_version` and `why_for_feedme`. They stay, and they are on the allow-list.
- **PR4:** the users seed (Dumitru, Alina) in `lib/db.js`.
- **Static copies:** the `public/` r5charts and lens copies of territories. R2.

---

## Waves and parallelism

| Wave | Tasks | Notes |
|---|---|---|
| A | 1, 2 | Parallel. Both are pure modules with no shared file. |
| B | 3 | Needs 1. |
| C | 4 | Needs 2 and 3. |
| D | 5 | Needs 4. The snapshot test switches to the imported context. |
| E | 6 | `shared.js` + `client.js`. Every later prompt task imports these helpers, so 6 goes alone. |
| F | 7, 8, 9, 10, 12 | Parallel. The file sets are disjoint (each task lists its files). |
| F2 | 11 | Starts once Task 9 is merged, because it imports `mascotLine` from `prompts/production.js`. It can run alongside any Wave F task still open other than 9. |
| G | 13 | The isolation test. Needs all of F and F2. |
| H | 14 | The leftover check and the allow-list. Needs 13. |

**Mechanical tasks that can be batched to one implementer:** 11 (inline prompts) and 12 (territories) are mechanical. Task 5 is small and can go with Task 4.

**Shared-file watch:** `lib/production.js` holds both the inline prompts (:262, :1505) and the `claude.VOUCHERS` callers (:1312, :1387). Both are in **Task 9** and nowhere else. `lib/ads.js` (the `MONEY` regex, :163) is only in **Task 10**. `lib/campaigns.js` is only in **Task 8**.

---

### Task 1: Kit schema, validators and the D10 required-minimum check

**Files:**
- Create: `engine/lib/brand-kit.js`. It is pure: no DB and no `brand-context` import.
- Test: `engine/test/brand-kit.test.js`

**Interfaces:**
- Produces:
  - `GROUPS: string[]`, the 13 stored group names, in the order given in Decisions.
  - `SCHEMA: {[group]: {[field]: Spec}}`. A `Spec` is one of:
    - `{type:'text', max, required?, desc, example}`
    - `{type:'list', of:Spec, max}`
    - `{type:'number', min, max}`
    - `{type:'bool'}`
    - `{type:'enum', values}`
    - `{type:'obj', fields}`
  - `validateGroup(group: string, value: unknown): object`. It returns a cleaned copy, with text trimmed. It throws `KitError` with message `` `kit:${group}: ${path} ${problem}` `` on an unknown key, a wrong type, an over-limit length or a missing required field.
  - `validateKit(kit: object): object`. It runs validateGroup on each present group and rejects unknown groups.
  - `requiredMissing(ctx: object): string[]`. It returns the dotted paths of D10 fields that are missing, and `[]` when the brand is ready.
  - `deepFreeze<T>(o: T): T`.
  - `class KitError extends Error`.

**Group fields.** Copy these into SCHEMA with `desc` and an AI-news `example`. Text limits are 120 for short fields and 600 for sentences unless noted.

| Group | Fields |
|---|---|
| market | `country` (ISO-3166 alpha-2, regex `^[A-Z]{2}$`, required), `country_name` (with article, e.g. "the Netherlands"; required, because `Intl.DisplayNames` drops the article), `place` (city or ""), `currency` (checked against `Intl.supportedValuesOf('currency')`, required), `locale` (checked through `Intl.getCanonicalLocales`, required), `language` (BCP-47, required). The timezone is NOT stored here; it comes from `brands.timezone`. |
| identity | `full_name`, `name_forms` (list of text, max 8), `name_play`, `end_card`, `codes` (list max 8), `mascot` (`{name, look}`, both may be "") |
| words | `category` (required, D10, e.g. "food delivery app" / "AI news account"), `domain`, `descriptor`, `pitch_kb`, `peers`, `competitor`, `competitors`, `consumer_line` |
| offer | `verified_features` (list max 20 of `{text, checked}`, where `checked` is `YYYY-MM-DD`; for AI-news it means "what the account promises"), `vouchers` (`{amounts: number[] (max 5, each 0-10000), terms: text}`) |
| audience | `primary`, `segments` (list), `not_for` (list) |
| content | `territories` (list max 20 of `{key, label, hint}`), `native_share` (number 0-1) |
| goal | `primary` (text), `kpis` (list of text, max 6) |
| capabilities | `vouchers`, `tracked_links`, `downloads`, `drops`, `app_store` (bool each) |
| people | `approvers` (list max 6 of text), `team_size` (number 1-50) |
| links, store, ads, characters | Validated shapes only; there is no consumer in PR2a. links: `{site, drop_page, utm_param}`. store: `{app_store_url, ct_code}`. ads: `{formats: list}`. characters: list of `{name, role}`. |

**Note on `native_share`.** The goal brief puts `native_share` with the content mix. It is stored in `content.native_share`, and `wantsBrandLook` (Task 6) reads it. Brand 1's value is the current 90/10 rule, 0.9.

**D10 required set.** `requiredMissing` returns a path for each of these that is empty:
- `core.name`
- `words.category`
- `market.country`, `market.currency`, `market.language`
- `brain.voice`, which comes from `ctx.brain.voice`. It is empty when it is "", still equal to the seed placeholder, or contains `___`.
- `offer.verified_features`, which needs at least 1 entry with text.

Vouchers, the app store, downloads and food words are **not** required, so the AI-news brand passes.

- [ ] **Step 1: Write the failing tests** in `engine/test/brand-kit.test.js`:
  - `validateGroup rejects unknown key`: `validateGroup('market', {...ok, colour:'x'})` throws, and the message matches `/kit:market: colour unknown/`.
  - `validateGroup enforces length`: `words.category` of 121 chars throws `/words.category|category too long/`.
  - `validateGroup rejects bad currency and locale`: `currency:'EURO'` throws, and `locale:'xx_YY!'` throws.
  - `validateGroup trims and returns a copy`: the input is not mutated.
  - `requiredMissing on AI-news brand is empty`. The context:
    - `{core:{name:'Signal Daily'}, words:{category:'AI news account'}, market:{country:'US', currency:'USD', language:'en'}, brain:{voice:'Calm, exact, no hype.'}, offer:{verified_features:[{text:'Three AI stories a day, sources linked', checked:'2026-11-18'}], vouchers:{amounts:[], terms:''}}, capabilities:{vouchers:false, downloads:false, app_store:false}}`
    - Expected result: `[]`.
  - `requiredMissing lists every gap`. On `{core:{name:''}, words:{}, market:{}, brain:{voice:'___'}, offer:{verified_features:[]}}` it returns exactly `['core.name','words.category','market.country','market.currency','market.language','brain.voice','offer.verified_features']`.
  - `deepFreeze freezes nested arrays`: `Object.isFrozen(f.offer.vouchers.amounts)` is true.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/brand-kit.test.js`. Expected: FAIL with `Cannot find module '../lib/brand-kit.js'`.
- [ ] **Step 3: Implement `engine/lib/brand-kit.js`.** Use one recursive `check(spec, value, path)` over the Spec types. For locale, use `Intl.getCanonicalLocales` inside try/catch. Import the seed Voice placeholder text from where `lib/db.js` defines it, if it is exported. Otherwise copy the one string into a named constant `VOICE_PLACEHOLDER`, with a comment pointing to its source line.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/brand-kit.js engine/test/brand-kit.test.js
git commit -m "Brand kit schema, validators and D10 required-minimum check"
```

### Task 2: Market helpers

**Files:**
- Create: `engine/lib/market.js` (pure)
- Test: `engine/test/market.test.js`

**Interfaces:**
- Produces:
  - `money(amount: number, m: {currency, locale}): string`. It uses `Intl.NumberFormat(locale, {style:'currency', currency, minimumFractionDigits:0, maximumFractionDigits:2})`.
  - `currencySymbol(m): string`
  - `currencyName(m): string`. It gives the plural name in English via `currencyDisplay:'name'`, so EUR gives "euros" and USD gives "US dollars".
  - `moneyPattern(m): RegExp`. It is global and case-insensitive, and matches the symbol or ISO code before or after a number, e.g. `€ 5`, `5€`, `EUR 5`, `10 $`, `$10`.
  - `todayIn(tz: string, d = new Date()): string`, as `YYYY-MM-DD` via `toLocaleDateString('sv-SE', {timeZone: tz})`.
  - `longDateIn(tz, d = new Date()): string`. It has the same shape as the current `remix.js:117` output (`en-GB`, `{weekday:'long', day:'numeric', month:'long', year:'numeric'}`), plus `timeZone`.
  - `languageName(tag: string): string`. It uses English `Intl.DisplayNames` of `new Intl.Locale(tag).language`, so `'en'` gives `'English'` and `'de-DE'` gives `'German'`.

- [ ] **Step 1: Write the failing tests.** These exact strings are the D3 anchors.
  - `money brand 1`:
    - `money(5,{currency:'EUR',locale:'en-NL'})` is `'€5'`.
    - `money(7.5,…)` is `'€7.5'`.
    - `money(1500,…)` is `'€1,500'`.
  - `money Test Brand`: `money(7,{currency:'USD',locale:'de-DE'})` is `'7 $'`. Normalise U+00A0 to a space before comparing, and state that in a comment.
  - `currencyName`: EUR gives `'euros'`, and USD gives `'US dollars'`.
  - `moneyPattern`:
    - The EUR pattern matches `'€5'`, `'5 €'` and `'EUR 10'`, and does not match `'5 apples'`.
    - The USD pattern matches `'$10'`, `'10 $'` and `'USD 10'`.
  - `todayIn crosses midnight by zone`: with `d = new Date('2026-11-18T23:30:00Z')`, `todayIn('Europe/Amsterdam', d)` is `'2026-11-19'` and `todayIn('America/New_York', d)` is `'2026-11-18'`.
  - `longDateIn`: `longDateIn('Europe/Amsterdam', new Date('2026-11-18T12:00:00Z'))` is `'Wednesday 18 November 2026'`.
  - `languageName`: `'en'` gives `'English'`, and `'de-DE'` gives `'German'`.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/market.test.js`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the signatures above in `engine/lib/market.js`. For `moneyPattern`, escape the symbol, and build `(?:SYM|CODE)\s?\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s?(?:SYM|CODE)`.
- [ ] **Step 4: Run.** Expected: PASS. If `money brand 1` fails on Node 24, stop and report. The snapshot byte-identity depends on it.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/market.js engine/test/market.test.js
git commit -m "Market helpers: money in brand currency and locale, today in brand time zone, language name"
```

### Task 3: Kit store and `getBrandContext`

**Files:**
- Create: `engine/lib/brand-kit-store.js`
- Test: `engine/test/brand-kit-store.test.js`

**Interfaces:**
- Consumes:
  - from Task 1: `GROUPS`, `validateGroup`, `deepFreeze` and `KitError`.
  - from `lib/brand-context.js`: `B()`.
  - from `lib/db.js`: the default connection, the way `lib/onboarding.js` gets it.
- Produces:
  - `getBrandContext(brandId: number, conn = db): Readonly<BrandContext>`.
    - The shape is `{core:{id, slug, name, status:'active'|'archived', monthly_cap_usd}, market:{…kit:market, timezone}, identity, words, offer, audience, content, goal, links, store, ads, characters, people, capabilities, brain:{voice}}`.
    - A group with no row is filled with the schema's empty defaults: `''`, `[]`, `false` or `0`.
    - `brain.voice` is the Voice row text from `brand_rules` for that brand.
    - It throws `KitError` when a stored row fails validation. It throws `Error('unknown brand <id>')` when no brand row exists.
  - `brandCtx(): Readonly<BrandContext>`, which is `getBrandContext(B().id)`.
  - `saveKitGroup(brandId, group, value, conn = db): void`. It validates, then upserts `kit:<group>` with the same `ON CONFLICT(brand_id,key) DO UPDATE` as onboarding.
  - `importKit(conn, brandId, kit, {dryRun = false, mode = 'replace'|'missing'}): {written: string[], skipped: string[]}`.
    - It validates the whole kit before it writes anything.
    - `missing` mode writes only the groups that have no row.
    - Everything is written in one transaction.
  - `removeKit(conn, brandId): number`. It deletes the `kit:%` rows and returns the count. This is the rollback.

- [ ] **Step 1: Write the failing tests:**
  - `getBrandContext joins brands columns`. Insert a brand with timezone `'Europe/Berlin'` and save a market group. Then `ctx.market.timezone === 'Europe/Berlin'`, `ctx.core.slug` is correct, and `Object.isFrozen(ctx.market)` is true.
  - `missing groups get empty defaults`: `ctx.capabilities.vouchers === false` and `ctx.offer.vouchers.amounts` deep-equals `[]`.
  - `broken stored row throws with group named`. Write the raw row `kit:offer` = `'{"vouchers":{"amounts":["x"]}}'` directly with SQL. `getBrandContext` throws `/kit:offer: vouchers.amounts\[0\]/`.
  - `brands are isolated`. Save `words.category` 'A' for brand X and 'B' for brand Y. Each context reads its own value.
  - `importKit dryRun writes nothing`: the row count is the same before and after.
  - `importKit is idempotent`: running it twice with mode `replace` gives an identical DB, and `missing` mode on the second run returns `written: []`.
  - `importKit validates before writing`: a kit with one bad group writes zero rows.
  - `removeKit leaves non-kit settings`: the `link` and `brand_end_clip` rows survive.
  - `brandCtx outside a brand throws NoBrand`.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/brand-kit-store.test.js`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement.** Read all rows with one `SELECT key, value FROM brand_settings WHERE brand_id=? AND key LIKE 'kit:%'`. For the Voice row, look in `lib/db.js` for how `brandText()` picks rows by section, and use the same section name.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.**
```bash
git add engine/lib/brand-kit-store.js engine/test/brand-kit-store.test.js
git commit -m "getBrandContext: validated, frozen brand context from kit rows in brand_settings"
```

### Task 4: Brand 1 import, the startup hook and the Test Brand fixture

**Files:**
- Create: `engine/scripts/brand1-kit.js`. This is data only: `export const BRAND1_KIT = {...}`.
- Create: `engine/scripts/brand1-import.js`. This is the CLI. Copy the shape of `scripts/brands-migrate.js`: `run(dbFile, {dryRun, rollback})`, `--db`, `--dry-run` (the default) and `--apply`, `--rollback`.
- Create: `engine/test/fixtures/testbrand-kit.js`. It exports `TESTBRAND_KIT` and `withTestBrand(fn)`, which inserts the brand row and kit once and runs fn inside `withBrand`.
- Modify: `engine/lib/brand-migrate.js`. At the end of the existing migration step, call `importKit(conn, 1, BRAND1_KIT, {mode:'missing'})`, but only when brand 1 exists. This is subject to PO decision 2. If the PO says manual, drop this one call and nothing else changes.
- Modify: `engine/test/brand-isolation.test.js`. Replace its inline `TEST_BRAND` object with an import from the fixture, so there is one Test Brand definition.
- Test: `engine/test/brand1-import.test.js`

**Interfaces:**
- Consumes: `importKit` and `removeKit` (Task 3), and `money` (Task 2), the latter only in tests.
- Produces: `BRAND1_KIT`, `TESTBRAND_KIT` and `withTestBrand`. These are what Tasks 5-13 use.

**BRAND1_KIT values.** Every value is copied *verbatim* from today's code. The source is named in a comment beside each field.
- `market`: `{country:'NL', country_name:'the Netherlands', place:'Amsterdam', currency:'EUR', locale:'en-NL', language:'en'}`.
- `identity`:
  - `full_name:'feedmeplzthanks'`
  - `name_play:'feed me plz, thanks'`
  - `end_card:'Stop scrolling. Just eat.'`
  - `codes`: the 5 strings of `BRAND_CODES` in `prompts/brand.js`
  - `mascot:{name:'BLOB', look:<the mascotLine text from prompts/production.js>}`
  - `name_forms`: from `textcheck.js:159`
- `words`:
  - `category:'food delivery app'`, `domain:'food'`, `descriptor:'swipe-based food delivery app'`
  - `pitch_kb:'a food-delivery app in Amsterdam with swipe-to-choose and group ordering'` (kb-pick.js:24)
  - `peers:'another food delivery or restaurant app'`, `competitor:'delivery app'`, `competitors:'delivery apps'`
  - `consumer_line:'a consumer food app in the Netherlands'` (marketing.js:14)
- `offer`:
  - `verified_features`: the `OFFER_FACTS` lines from `prompts/campaign.js`, minus the voucher sentence (that sentence is built from `offer.vouchers`), each with `checked:'2026-11-18'`. "FeedMe is in the Netherlands." is one entry.
  - `vouchers:{amounts:[5,10,15], terms:<the sentence tail used today>}`
- `capabilities`: `{vouchers:true, tracked_links:true, downloads:true, drops:true, app_store:true}`.
- `goal`: `{primary:'downloads', kpis:['downloads','vouchers used','drop reservations']}`.
- `people`: `{approvers:['Dumitru','Alina'], team_size:2}`.
- `content`: `{territories: <TERRITORIES from lib/db.js:328, verbatim>, native_share:0.9}`.
- `links`, `store`, `ads`, `characters`: fill them from `lib/campaign.js` measurement text (drop page `?utm=`, App Store `ct` code) and `AD_FORMATS` where the values exist today. Leave them empty otherwise.

**TESTBRAND_KIT values.**
- Brand row: slug `testbrand`, name `Test Brand`, timezone `Europe/Berlin`.
- `market`: `{country:'DE', country_name:'Germany', place:'Berlin', currency:'USD', locale:'de-DE', language:'de-DE'}`.
- `words.category:'garden tools'`.
- `identity`: `{full_name:'testbrand', name_forms:['Test Brand','testbrand'], mascot:{name:'', look:''}}`, with the other fields neutral.
- `offer.vouchers.amounts:[7,12]`.
- `capabilities`: all true. This exercises every branch with foreign values.
- `people.approvers:['Tess','Theo']`.
- `content.territories`: two neutral garden entries.
- `brain.voice`: insert a Voice rule row "Plain and practical."

- [ ] **Step 1: Write the failing tests** in `engine/test/brand1-import.test.js`:
  - `BRAND1_KIT validates`: `validateKit(BRAND1_KIT)` does not throw.
  - `TESTBRAND_KIT validates and contains no forbidden word`. `JSON.stringify(TESTBRAND_KIT)` is checked with `findForbidden` from `test/brand1-words.js`. Create that file in this task with the 7.2.1 list: FeedMe, feedme, Feed Me, feedmeplzthanks, Amsterdam, Netherlands, NL, student, €, EUR, BLOB, Fred May, Frank Mey, Dumitru, Alina, "Stop scrolling. Just eat.". Matching is case-sensitive substrings, except `NL` and `EUR`, which match only as whole words. Export `FORBIDDEN` and `findForbidden(text): string[]`.
  - `import dry-run prints plan and writes nothing`: `run(tmpDb, {dryRun:true})` returns 13 groups in `written`, and the DB has no `kit:` rows.
  - `import apply then re-apply is idempotent`: the second apply produces the same rows.
  - `rollback removes kit rows only`.
  - `brand 1 context round-trips`. After apply, `getBrandContext(1).offer.vouchers.amounts` deep-equals `[5,10,15]`, and `money(5, ctx.market)` is `'€5'`.
  - `startup import is insert-missing`. Run the migration twice on a temp DB and change one group in between. The change survives.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/brand1-import.test.js`. Expected: FAIL (modules not found).
- [ ] **Step 3: Implement** the files listed above.
- [ ] **Step 4: Run** this test and `test/brand-isolation.test.js`. Expected: both PASS.
- [ ] **Step 5: Commit.**
```bash
git add engine/scripts/brand1-kit.js engine/scripts/brand1-import.js engine/lib/brand-migrate.js engine/test/fixtures/testbrand-kit.js engine/test/brand1-words.js engine/test/brand1-import.test.js engine/test/brand-isolation.test.js
git commit -m "Brand 1 kit import (dry-run, rollback, insert-missing at startup) and Test Brand fixture"
```

### Task 5: Snapshot test builds from the imported brand 1 context *(small; can be batched with Task 4)*

**Files:**
- Modify: `engine/test/prompts-snapshot.test.js` (setup block only)

**Interfaces:**
- Consumes: `importKit` (Task 3) and `BRAND1_KIT` (Task 4).

- [ ] **Step 1: Change the setup.** Before the first `snap(...)`, run `importKit(db, 1, BRAND1_KIT, {mode:'replace'})`, then enter brand 1 as today. Add one guard test, `snapshot brand context is the imported kit`, which asserts `brandCtx().identity.end_card === 'Stop scrolling. Just eat.'`.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/prompts-snapshot.test.js`. Expected: PASS, and `git status engine/test/snapshots` shows no change. No prompt reads the context yet, so this proves the setup alone does not change output.
- [ ] **Step 3: Commit.**
```bash
git add engine/test/prompts-snapshot.test.js
git commit -m "Prompt snapshots run against brand 1's imported kit"
```

### Task 6: `shared.js` and `client.js` read the context

**Files:**
- Modify: `engine/lib/prompts/shared.js`
- Modify: `engine/lib/client.js`
- Modify: `engine/lib/claude.js` (re-exports, if names change shape)
- Modify: `engine/lib/textcheck.js` (only the `ask()` call at :297 if it passes `system`; no other line)
- Modify, to update constant callers:
  - `engine/lib/statics.js` (:66 local `VOUCHERS`, replace with `VOUCHERS(brandCtx())`; :86)
  - `engine/routes/statics.js:41`
  - `engine/routes/productions.js:14,132`
  - `engine/routes/pictures.js:5,10`
- Modify: `engine/test/snapshots/prompts/exports.txt`. Apply only the approved diff (see Step 4).
- Test: `engine/test/prompts-shared.test.js`

**Interfaces:**
- Consumes: `brandCtx` (Task 3), and `money`, `languageName` and `currencyName` (Task 2).
- Produces (later tasks rely on these exact names):
  - `SYSTEM(ctx = brandCtx()): string`. For brand 1 it is byte-identical to today's `SYSTEM` string.
  - `BRANDING_HINT(ctx = brandCtx()): {human, light, branded}`
  - `VOUCHERS(ctx = brandCtx()): number[]`, which is `ctx.capabilities.vouchers ? ctx.offer.vouchers.amounts : []`
  - `AD_VOUCHERS(ctx = brandCtx()): number[]`, the same rule
  - `voucherList(ctx): string`. For brand 1 it gives `€5, €10 or €15`. It uses `money` and joins the last item with " or ".
  - `approversPhrase(ctx): {names: string, verb: 'ask'|'asks'}`. Two names give `'Dumitru or Alina'`/`'ask'`, one name gives `'Tess'`/`'asks'`, and none gives `'the team'`/`'asks'`.
  - `teamOf(ctx): string`. `team_size` 2 gives `'a team of two'`. Use number words one to ten, then digits.
  - `outputLanguage(ctx): string`, which is `languageName(ctx.market.language)`.
  - `wantsBrandLook(...)` keeps its signature and reads `ctx.content.native_share` instead of the literal 0.9 or 90.
  - `ask()` in client.js sends `system: SYSTEM(brandCtx())`.

- [ ] **Step 1: Write the failing tests** in `engine/test/prompts-shared.test.js`:
  - `SYSTEM for Test Brand has no forbidden words`. Under `withTestBrand`, `findForbidden(SYSTEM())` deep-equals `[]`, and the output contains `'Test Brand'` and `'Tess or Theo ask'`.
  - `SYSTEM with one approver uses asks`. Build the ctx with approvers `['Tess']`; the output contains `'When Tess asks'`.
  - `SYSTEM outside a brand throws NoBrand`.
  - `ask outside a brand rejects with NoBrand`. In demo mode, `await assert.rejects(ask(...), NoBrand)`.
  - `VOUCHERS is empty when vouchers capability is off`.
  - `voucherList Test Brand`: the result is `'7 $ or 12 $'` after NBSP normalisation.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/prompts-shared.test.js`. Expected: FAIL (`SYSTEM is not a function`).
- [ ] **Step 3: Implement.** Rebuild the SYSTEM sentence from:
  - `core.name`, `identity.full_name`, `words.descriptor` and `market.place`
  - `approversPhrase`
  - `outputLanguage`, where today's text says English

  BRANDING_HINT strings use `core.name`. Update the outside callers listed under Files to call the functions.
- [ ] **Step 4: Run** the new test, then `test/prompts-snapshot.test.js`.
  - Expected: the new test PASSes. The snapshot test FAILs only on `exports.txt`, and only on the lines for `SYSTEM`, `VOUCHERS`, `AD_VOUCHERS` and `BRANDING_HINT`, which each become `: function`.
  - Any other diff is a bug. Fix the code, not the snapshot.
  - With PO approval of decision 1, run `UPDATE_SNAPSHOTS=1` for this one file. Check that `git diff --stat engine/test/snapshots` shows only `exports.txt`.
- [ ] **Step 5: Run the full suite.** Expected: PASS.
- [ ] **Step 6: Commit.**
```bash
git add engine/lib/prompts/shared.js engine/lib/client.js engine/lib/claude.js engine/lib/textcheck.js engine/lib/statics.js engine/routes/statics.js engine/routes/productions.js engine/routes/pictures.js engine/test/prompts-shared.test.js engine/test/snapshots/prompts/exports.txt
git commit -m "System prompt, branding hints and vouchers read the brand context"
```

### Tasks 7-12: shared rules

These rules apply to every task in Wave F.

- **Signature pattern.** Each builder gets `ctx = brandCtx()` as a default. Use `opts.ctx` where the builder has an options object, otherwise a new last parameter. Read every brand value from ctx, through the Task 6 helpers where one exists.
- **Grep check.** Before you finish, grep each file you touch for the forbidden list. Every remaining hit must be one of:
  - a demo reply (canned answer text);
  - a PR5 JSON key (`feedme_version`, `why_for_feedme`);
  - identity or brandbook work, which is out of scope.

  List those hits in the PR body. Task 14 puts them on the allow-list.
- **Failing test first.** Each task adds `engine/test/prompts-<area>.test.js`. For each builder in the area, it runs the builder under `withTestBrand` with fetch stubbed the way the snapshot test does, captures the system and user text, and asserts `findForbidden(text)` deep-equals `[]`.
  - Before the change this fails and lists the FeedMe words. That is the expected failure.
  - After the change, `test/prompts-snapshot.test.js` must pass with **no** snapshot change.
- **Commands.**
  - `cd engine && node --test --import ./test/setup.js test/prompts-<area>.test.js`
  - `cd engine && node --test --import ./test/setup.js test/prompts-snapshot.test.js`

### Task 7: `brand.js` and `swaptest.js`

**Files:**
- Modify: `engine/lib/prompts/brand.js`, `engine/lib/swaptest.js` (:13 `LABELS`, :30 `unbrand`)
- Modify: `engine/test/snapshots/prompts/exports.txt`, only if decision 1 is approved, for `RULEBOOK`, `ANCHOR_SPEC` and `BRAND_CODES`
- Test: `engine/test/prompts-brand.test.js`

**Interfaces:**
- Produces:
  - `RULEBOOK(ctx)`, `ANCHOR_SPEC(ctx)` and `BRAND_CODES(ctx)`, the last of which returns `ctx.identity.codes`.
  - `anchorRule(anchor, {mascot, branding, ctx})`, where the mascot name comes from `ctx.identity.mascot.name` and the whole mascot clause is dropped when the name is "".
  - `unbrandPattern(ctx): RegExp`, built from `identity.name_forms`, `full_name` and `name_play`. `unbrand(text, ctx)` replaces matches with `'[brand]'`.
- Callers to check. These callers do not change, but they must still pass a ctx or rely on the default:
  - `swapTest`: lib/ads.js, db.js, swaptest.js, skilltests.js, production.js, jobs.js, adapt.js
  - `rewriteGeneric`: lib/ads.js, swaptest.js, production.js, jobs.js, adapt.js
  - `brandProfile`, `compareBrands`: lib/brands.js
  - `suggestBrandUpdates`: lib/proposals.js
- Phrase fields: "FeedMe rulebook:" uses `core.name`. "a brand outside food" uses `words.domain`. "another food delivery or restaurant app" uses `words.peers`. "any delivery app" uses `words.competitor`.

**Steps:**
- [ ] Step 1: Write `prompts-brand.test.js` with three cases.
  - The forbidden-word check on each builder.
  - `unbrand Test Brand`: `unbrand('Test Brand is great', ctx)` is `'[brand] is great'`.
  - `unbrand brand 1 matches today`: for the inputs `'feedmeplzthanks'`, `'Feed Me'` and `'FeedMe'`, the result equals today's regex output.
- [ ] Step 2: Run it. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run it and the snapshot test. Expected: PASS, with no snapshot change other than the approved exports lines.
- [ ] Step 5: Commit with `"Brand prompts and swap test unbranding read the brand context"`.

### Task 8: `campaign.js`, plus people and "today" in `lib/campaigns.js`

**Files:**
- Modify: `engine/lib/prompts/campaign.js`, `engine/lib/campaigns.js` (:93 `PEOPLE()`, :98 "Budget (€)", :352 room today, :551 `KPIS` re-export)
- Test: `engine/test/prompts-campaign.test.js`

**Interfaces:**
- Produces:
  - `offerFacts(ctx): string[]`. When `capabilities.vouchers` is on, this is the voucher sentence built with `voucherList`. Then come the `verified_features` texts, in stored order.
  - `kpis(ctx): string[]`, which returns `goal.kpis`.
  - `measurementText(ctx): string`. It joins one clause per capability: `tracked_links` gives the drop page `?utm=` clause, `app_store` gives the `ct` code clause, and `downloads` and `vouchers` give the downloads and vouchers clause. Clause order is today's order.
  - `KPIS` stays exported as `kpis` through `lib/campaigns.js`. Check its importers with grep, and update them to call `kpis(brandCtx())`.
- Phrase fields:
  - "FEEDME BRAND BOOK" becomes `` `${core.name.toUpperCase()} BRAND BOOK` ``.
  - "budget in euros that fits a team of two" is built from `currencyName` and `teamOf`.
  - The room team fallback and the `slotsSpec` fallback use `people.approvers`.
  - "Budget (€)" becomes `` `Budget (${currencySymbol(ctx.market)})` ``.
  - Room "today" becomes `longDateIn(ctx.market.timezone)` or `todayIn`, keeping today's format at :352.
  - `euros()` becomes `money(…, ctx.market)`.

**Steps:**
- [ ] Step 1: Write `prompts-campaign.test.js` with four cases.
  - The forbidden-word check on `writeStep`, `divergeIdeas` and `critiqueIdeas`.
  - `no voucher clause when capability off`: the text does not match `/voucher/i`.
  - `single approver`: the text contains `'a team of one'`.
  - `room today uses brand zone`: stub `Date` at `2026-11-18T23:30:00Z` for brand timezone `Pacific/Auckland` and assert the 19th. Brand 1's snapshot fixes the date already. Read how the snapshot test fixes time, and do it the same way.
- [ ] Step 2: Run it. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run it and the snapshot test. Expected: PASS, with no snapshot change.
- [ ] Step 5: Commit with `"Campaign prompts read offer, KPIs, measurement, people and market from the brand context"`.

### Task 9: `production.js` (prompts and lib) and its voucher callers

**Files:**
- Modify: `engine/lib/prompts/production.js`
- Modify: `engine/lib/production.js`. This means the inline prompts at :262 and :1505, and the `claude.VOUCHERS` uses at :1312 and :1387.
- Modify: `engine/lib/concept-production.js` (:93-95)
- Modify: `engine/lib/ad-video.js` (:63-71)
- Test: `engine/test/prompts-production.test.js`

**Interfaces:**
- Produces:
  - `mascotLine(flag, ctx)` (flag is the true/false/null tick) and `mascotCode(ctx)`; mascotLine returns "" when there is no mascot.
  - `amountPattern(ctx)`, which replaces the module `AMOUNT` regex and uses `moneyPattern`.
  - `fixVoucher(text, ctx)` and `voucherIssues(text, ctx)`. Their outputs for brand 1 on the `helpers.txt` inputs stay byte-identical.
  - `writeScript`, `writeOverlay`, `writeVariants`, `writeHeadlines` and `writeSwap` gain `opts.ctx`.
  - `VARIANT_AXES` keeps its name. If it holds voucher text, it becomes `VARIANT_AXES(ctx)`, and `lib/production.js:1203` (`AXES`) is updated in this task. Add it to the exports diff for decision 1.
- Callers to check:
  - `writeScript`: concept-production, production, voice, jobs, ad-video, routes/sprints, routes/productions, routes/ad-video
  - `writeOverlay`, `writeVariants`: lib/production.js
  - `writeHeadlines`: lib/static-variants.js
  - `writeSwap`: lib/character-swap.js
- Phrase fields: "in the FeedMe codes" uses `core.name`. "A finished FeedMe static ad" uses `core.name`. The `variant_note` "€X sign-up voucher" is built from `currencySymbol` and the voucher terms. The offer axis text uses `voucherList`. Demo captions such as `#FeedMe` and the end-card cta stay as canned demo replies, and are allow-listed in Task 14.

**Steps:**
- [ ] Step 1: Write `prompts-production.test.js` with three cases.
  - The forbidden-word check on the five builders and on the inline prompts. Reach the inline prompts through their exported entry points with fetch stubbed.
  - `fixVoucher Test Brand clamps to 7 or 12`.
  - `no offer axis when vouchers off`.
- [ ] Step 2: Run it. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run it and the snapshot test. Expected: PASS, with `helpers.txt` unchanged.
- [ ] Step 5: Commit with `"Production prompts, voucher helpers and inline production prompts read the brand context"`.

### Task 10: `ads.js` (prompts) and `lib/ads.js`

**Files:**
- Modify: `engine/lib/prompts/ads.js`
- Modify: `engine/lib/ads.js` (:163 inline prompt, :193 `MONEY` regex)
- Modify: `engine/lib/tiktok-ads.js`, only the `cleanAds` call site if its signature changes
- Test: `engine/test/prompts-ads.test.js`

**Interfaces:**
- Produces:
  - `voucherOf(text, ctx)`, which checks against `AD_VOUCHERS(ctx)`. Its callers are lib/statics.js and lib/production.js. Do not edit those files; they already pass through the Task 6 helpers, and the default ctx covers them.
  - The validation message `` `is not ${voucherList(ctx)}` ``.
  - The `MONEY` regex is replaced by `moneyPattern(ctx.market)`.
- Phrase fields: MOFU/BOFU "FeedMe's answer" and "they know FeedMe" use `core.name`. "say \"delivery apps\"" uses `words.competitors`. The voucher line is dropped when the vouchers capability is off.
- Callers: `suggestAds` in lib/ads.js, `cleanAds` in lib/tiktok-ads.js.

**Steps:**
- [ ] Step 1: Write `prompts-ads.test.js` with three cases.
  - The forbidden-word check on `suggestAds` and `cleanAds`.
  - `voucherOf rejects 5 for Test Brand`.
  - `no voucher line when off`.
- [ ] Step 2: Run it. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run it and the snapshot test. Expected: PASS.
- [ ] Step 5: Commit with `"Ad prompts and money matching read the brand context"`.

### Task 11: `radar-adapt.js`, `marketing.js`, `legacy-sprints.js`, `kb-pick.js`, `remix.js` and the remaining inline prompts *(mechanical; one implementer, or split by file)*

**Files:**
- Modify: `engine/lib/prompts/radar-adapt.js`, `engine/lib/prompts/marketing.js`, `engine/lib/prompts/legacy-sprints.js`, `engine/lib/kb-pick.js`
- Modify: `engine/lib/remix.js` (:117 `today`)
- Modify: `engine/lib/parts.js` (:41, :97, :136-139), `engine/lib/library-adapt.js` (:31), `engine/lib/knowledge.js` (:180)
- Test: `engine/test/prompts-radar-marketing.test.js`

**Phrase map:**

| Location | Today | New source |
|---|---|---|
| radar-adapt :336, :356 | "in English, in FeedMe's voice" | `outputLanguage` + `core.name` |
| radar-adapt :350, :357 | "FeedMe's own version" | `core.name` |
| radar-adapt :403 | "FeedMe is a food delivery app." | `core.name` + `words.category` |
| radar-adapt :425, :437 | "FEEDME BRAND NOTES", "FEEDME BRAND KIT" | upper-cased `core.name`. The `brandKit` argument (brandbook kitText) stays as passed; it belongs to PR2b. |
| radar-adapt :504 | "swipe-based food delivery app in Amsterdam" | `words.descriptor` + `market.place` |
| radar-adapt :542 | "in English" | `outputLanguage` |
| radar-adapt BLOB lines | BLOB | `mascotLine(flag, ctx)` and `mascotCode(ctx)` from Task 9 (import them; passing ctx as the flag silently drops the line for brand 1) |
| marketing :13 | "Dumitru and Alina decide" | approvers joined with " and " |
| marketing :14 | consumer line | `words.consumer_line` |
| marketing :63, :78, :112 | "FeedMe" | `core.name`, `outputLanguage`. The App Store audit sentence is kept only when `capabilities.app_store`. |
| legacy-sprints :22, :62, :136 | "FeedMe rulebook", "definitely FeedMe" | `core.name` |
| legacy-sprints :137 | "in English" | `outputLanguage` |
| kb-pick :24 | the pitch | `` `TASK (${core.name}, ${words.pitch_kb})` `` |
| remix :117 | `today` | `longDateIn(ctx.market.timezone)` |
| parts, library-adapt, knowledge | inline brand words | the same fields |

**Callers to check:**
- `analyzeRadarItem`: jobs, parts
- `readParts`: batch, parts, adapt, routes/radar
- `adaptChat`: adapt
- `writeRemixes`: remix
- `storeAudit`: store-page
- `hookMatrix`: hooks
- kb-pick is imported by campaigns, doctor, knowledge and scripts/kb-eval/approaches.js. The script must already run under `enterBrand`; check it, and if it does not, add the `brandArg()` pattern.

Demo replies containing FeedMe, students, Amsterdam, Alina and Dumitru stay and are allow-listed in Task 14.

**Steps:**
- [ ] Step 1: Write `prompts-radar-marketing.test.js` with the forbidden-word check on every exported async builder in the four modules, and on the remix and parts entry points.
- [ ] Step 2: Run it. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run it and the snapshot test. Expected: PASS.
- [ ] Step 5: Commit with `"Radar, marketing, legacy sprint, kb-pick and remaining inline prompts read the brand context"`.

### Task 12: Territories from the kit *(mechanical)*

**Files:**
- Modify: `engine/lib/db.js`. Remove `TERRITORIES` at :328, or keep it as a deprecated re-export only if a non-route importer exists. Check with grep.
- Modify: `engine/routes/radar.js` (:66, 215, 263, 667, 703)
- Test: `engine/test/territories.test.js`

**Interfaces:**
- Produces: `territories(ctx = brandCtx())`, which returns `ctx.content.territories`. It is a local one-line helper in `routes/radar.js`; do not add it to `lib/brand-kit-store.js`.

**Steps:**
- [ ] Step 1: Write the failing test `radar territories follow the brand`. Under `withTestBrand`, the radar route (or its exported handler) returns the two garden territories. For brand 1 it returns today's list.
- [ ] Step 2: Run it. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run it, then the full suite. Expected: PASS.
- [ ] Step 5: Commit with `"Radar territories come from the brand kit"`.

### Task 13: Isolation test 7.2 item 1, over every prompt builder

**Files:**
- Create: `engine/test/brand-prompts-isolation.test.js`
- Create: `engine/test/fixtures/creative-neutral/`. Copy the *file names* of `test/fixtures/creative`, and give each file neutral garden-tool content, because the creative split is out of PR2a.

**Interfaces:**
- Consumes: `withTestBrand`, `findForbidden` and the fetch-stub pattern from `prompts-snapshot.test.js`. Copy the stub in; do not import it, because the snapshot file runs its own suite on import.

**Steps:**
- [ ] **Step 1: Write the test.**
  - Set `ENGINE_CREATIVE_DIR` to the neutral dir.
  - **Completeness.** Enumerate the exports of `lib/prompts/*.js` and `lib/kb-pick.js` whose value is an `AsyncFunction`. Each must be either in a `CASES` map (name to a function that calls it with neutral args) or in an explicit `SKIP` map (name to a reason). A new builder that is in neither map fails the test with the message `` `add ${name} to CASES or SKIP` ``.
  - **Text check.** For each case, run it under `withTestBrand`, capture every request's system and user text, and assert `findForbidden(text)` deep-equals `[]`. On failure, print the builder name and the offending words. Demo *answers* are not checked; they are covered by the Task 14 allow-list.
  - **Brand 1 sanity case.** Run one builder under brand 1 and assert `findForbidden` is not empty. This proves the checker is live.
- [ ] Step 2: Run `cd engine && node --test --import ./test/setup.js test/brand-prompts-isolation.test.js`. Expected: PASS once Wave F is merged. If it fails, the named builder goes back to its owning task, and is not added to SKIP.
- [ ] Step 3: Commit.
```bash
git add engine/test/brand-prompts-isolation.test.js engine/test/fixtures/creative-neutral
git commit -m "Isolation test: every prompt builder for Test Brand is free of brand 1 words"
```

### Task 14: Leftover check 7.3 with an explicit allow-list, and the PR notes

**Files:**
- Create: `engine/test/leftover.test.js`
- Create: `engine/test/leftover-allow.json`
- Create: `docs/superpowers/plans/2026-11-18-pr2a-pr-notes.md`. This is the PR body source. It is requested in the task, so it is not a report file.

**Interfaces:**
- Consumes: `FORBIDDEN` and `findForbidden` (Task 4).
- Allow-list entry shape: `{file: string, term: string, max: number, reason: string, slice: 'PR2b'|'PR3'|'PR4'|'PR5'|'demo'|'import-data'}`.

**Steps:**
- [ ] **Step 1: Write the test.**
  - Walk `engine/lib`, `engine/routes`, `engine/public`, `engine/scripts` and `cloudflare/`. Skip `node_modules`, binary files, `engine/scripts/brand1-kit.js` and `engine/scripts/brand1-import.js`.
  - Count each forbidden term per file.
  - Assert that every `(file, term)` count is no greater than its allow-list `max`, and that every count without an allow-list entry is 0.
  - **Stale entries.** Also assert that every allow-list entry still has `count >= 1`, so a stale entry fails and the list only shrinks.
  - On failure, print `file term count (allowed max)`.
- [ ] **Step 2: Generate the allow-list.** Generate it once from the actual counts with a throwaway script; do not hand-count. Give every entry a real reason and slice. Expected groups:
  - identity and brandbook, which go to PR2b: `lib/db.js` SEED_RULES and BRAND_SECTIONS_ADDED, `lib/pictures.js`, `lib/shots.js`, `lib/textcheck.js` NAME_FORMS
  - users seed, which goes to PR4: `lib/db.js`
  - renames, which go to PR5: `moreFeedMe`, `feedme_version`, `why_for_feedme`, `FEEDME_BRAND_ID`
  - demo replies, slice `demo`
  - `public/` UI copy and the static territories copies (PR2b/PR3)
  - `cloudflare/`
  - accounts and goals (PR3): tiktok-ads ACCOUNT, downloads GOAL, store-page
  - `routes/` UI copy (e.g. routes/productions.js BLOB/FeedMe/€ labels) (PR2b) and the BLOB checks in lib/production.js (PR2b mascot identity)
- [ ] **Step 3: Run** the test and the full suite: `cd engine && node --test --import ./test/setup.js 'test/*.test.js'`. Expected: PASS.
- [ ] **Step 4: Write the PR notes.** Include:
  - the storage decision
  - the `exports.txt` diff (constants that are now functions)
  - every phrase field added beyond the Task 1 table
  - the out-of-PR2a list from this plan
  - the allow-list totals per slice
  - what was not verified: real LLM calls (tests run in demo mode), staging startup import, and Node 24 ICU if CI has not run yet
- [ ] **Step 5: Commit.**
```bash
git add engine/test/leftover.test.js engine/test/leftover-allow.json docs/superpowers/plans/2026-11-18-pr2a-pr-notes.md
git commit -m "Leftover check with explicit allow-list, and PR2a notes"
```

---

## Decisions for the product owner

1. **`exports.txt` diff.** The constants `SYSTEM`, `VOUCHERS`, `AD_VOUCHERS`, `BRANDING_HINT`, `BRAND_CODES`, `RULEBOOK`, `ANCHOR_SPEC` (and `VARIANT_AXES` if it holds voucher text) become functions of the brand context. Their lines in `exports.txt` change to `: function`. Every prompt text, `system.txt` and `helpers.txt` stay byte-identical. The alternative is to keep FeedMe-valued constants next to new functions, which leaves brand 1 data in code.
2. **Brand 1 kit import timing.** The plan runs it automatically at engine start in insert-missing mode, so staging keeps working right after the merge. The alternative is a manual `scripts/brand1-import.js --apply` step on each environment, as D20 data changes usually are. If the PO picks manual, Task 4 drops one call.
3. **Brand 2's `market.country`** (the AI-news creator account). It is needed for D10, but the briefs do not say which country it is. It is not blocking for PR2a.
