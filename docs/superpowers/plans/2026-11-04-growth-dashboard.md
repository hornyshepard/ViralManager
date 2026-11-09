# Growth Dashboard (steps 1–3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Vetto pulls a brand's App Store downloads (App Store Connect API) and its installs and activated users (PostHog) by itself, and Signal shows them against the brand's target with the TikTok posts on the same timeline. Nobody types downloads any more.

**Architecture:** Each brand keeps its keys in one new brand table, `brand_connections`; the secret part is sealed with `lib/secrets.js` (`ENGINE_SECRET_KEY`, already set on staging and production). Two small clients (`lib/asc.js`, `lib/posthog.js`) fetch the data. `lib/growth-sync.js` writes it into `daily_downloads` (existing) and `daily_app_events` (new), and the scheduler runs it every 6 hours. `lib/r16-data.js` gives Signal a `growth` object; `public/r16/spaces/signal.js` draws it. Every function takes a `brandId`. Until the brand switch exists, a request's brand is FeedMe (`currentBrandId`).

**Tech Stack:** Node 24 (built-in `crypto`, `zlib`, `fetch`), Express, SQLite (`lib/db.js`), `node --test`. No new dependency.

**Spec:** `system/GROWTH-DASHBOARD.md` (decisions 1–22). Executors read it first.

## What main changed since 4 Nov (read 9 Nov 2026)
PR #192 (the measuring loop) and PR #190/#191 (marketing skills) landed on `main` after this plan was written. They touch the same pages, so Tasks 4, 6 and 7 below were updated for them. What they added:
- **Tracked links** (`lib/links.js`, `routes/links.js`, Signal → Links): `/go/<code>` counts a tap and sends the person on to FeedMe's link with the code as its `ct`. "Make the bio links" makes `tt_<account>_bio`. This is decision 9(b) done on Vetto's side. Tables `tracked_links`, `link_clicks`, `ct_downloads` (all brand tables).
- **Downloads per link** (`ct_downloads`): App Store Connect's Campaigns numbers, typed or pasted as CSV once a week. Still typing by hand; step 4b replaces it.
- **`POST /signal/numbers.json`** (`routes/links.js`): the Signal dashboard's evening form saves the day's downloads (`downloads.save`) and each account's followers and vouchers. A second place where downloads are typed, besides `/downloads`.
- **What came back** (`lib/measure.js`): the week in six rows; the first is "Downloads typed", 7 of 7 days, linking to `/downloads` with "Type a day".
- **`lib/r16-data.js`** now returns `tonight` (with `tonight.downloads`), `downloadDays` (last 14 rows of `daily_downloads`), `links` and `measure`. None of these name `brand_id`.
- **Signal** (`public/r16/spaces/signal.js`): tabs Posted, Numbers, Downloads (`gauge`, `pace`, `byday`), Links (`taps`, `linkrows`); downloads are typed in the `tonight` block, in `byday`, and are an item of the `routine` checklist. The goal is still `M.goal || 1500`.
- `lib/store-page.js` reads the public App Store page (no key). It does not overlap with the App Store Connect API.

## Global Constraints
- Node >= 24; no new npm dependency (JWT signing and gunzip use `node:crypto` and `node:zlib`).
- English in code and UI. Match the surrounding code: comment density, one-line header comment per file saying what it is and who reads it.
- Every new table is listed in `engine/lib/brand.js` (`BRAND_TABLES` for brand data). `test/brand-migrate.test.js` fails otherwise.
- Every new query on a brand table names `brand_id`.
- A secret is never sent to the browser, never written to a log, never put in an error message. It is pasted once and shown as "set".
- Unknown is never shown as zero. A day that was not pulled has no row; a day Apple says had no sales is 0.
- New CSS uses the tokens of `engine/public/theme.css` only (`DESIGN.md`); `npm test` has a design detector.
- No paid call. App Store Connect and PostHog reads are free.
- Tests never reach the network: they stub `globalThis.fetch` (see `test/setup.js`).
- Run all tests with `npm test --prefix engine`. Work on the branch `claude/tiktok-appstore-dashboard-dd9c37` (decision 20; it starts from `main` at 73282d3); commit after each task.

## Review Focus
1. App Store Connect answers 404 for a day with no sales → that day is stored as 0, not as an error (Task 2).
2. The newest days are not out yet (Apple's report lags about a day, in Pacific time) → those days are skipped and get no row, never a 0 (Task 4).
3. A wrong, revoked or malformed key → the connection shows "failing" with a readable reason, and Signal shows the source as failing, not a zero (Tasks 1, 4, 6).
4. The `.p8` key pasted with or without its BEGIN/END lines, with `\r\n` or extra spaces → it still signs (Task 2).
5. Brand isolation: brand 2 never reads or overwrites brand 1's keys, downloads or events (Tasks 1, 4).
6. No place is left where a person types the day's downloads: `/downloads`, `POST /signal/numbers.json`, and Signal's `tonight` and `byday` blocks (Task 6). Followers, vouchers and the per-link CSV stay typed.

---

### Task 1: Per-brand connections, with sealed secrets

**Files:**
- Create: `engine/lib/connections.js`
- Modify: `engine/lib/brand.js` (add `'brand_connections'` and `'daily_app_events'` to `BRAND_TABLES`; add `currentBrandId`)
- Test: `engine/test/connections.test.js`

**Interfaces:**
- Produces:
  - `KINDS`: `{ asc: { label: 'App Store Connect', fields: ['issuer_id', 'key_id', 'vendor_number', 'app_apple_id'], secret: 'private_key' }, posthog: { label: 'PostHog', fields: ['host', 'project_id', 'install_event', 'activation_event'], secret: 'api_key', defaults: { host: 'https://eu.posthog.com', install_event: 'Application Installed', activation_event: 'feed checkout_handoff_started' } }, play: { label: 'Google Play', fields: [], secret: null, soon: true } }`
  - `saveConnection(brandId: number, kind: string, { config: object, secret?: string }, userId?: number) -> Connection`. An empty or missing `secret` keeps the stored one. Unknown kind, unknown field, or `play` throw `Error` with a sentence for the page.
  - `getConnection(brandId, kind) -> Connection | null`, where `Connection = { kind, label, config, hasSecret: boolean, lastSyncAt, lastOkAt, lastError, lastDay }`. Never the secret.
  - `listConnections(brandId) -> Connection[]`: one per kind in `KINDS`, with `null` fields when not set.
  - `secretOf(brandId, kind) -> string | null`: the opened secret, for the sync only.
  - `recordSync(brandId, kind, { ok: boolean, error?: string, lastDay?: string }, now = new Date())`
  - `health(conn, now = new Date()) -> 'never' | 'ok' | 'stale' | 'failing'`: `failing` when the last sync failed; `stale` when `lastOkAt` is older than 36 hours; `never` with no sync yet.
  - `currentBrandId(req) -> number` in `lib/brand.js`: returns `FEEDME_BRAND_ID` (the brand switch replaces it later).
- Table: `brand_connections (brand_id INTEGER NOT NULL REFERENCES brands(id), kind TEXT NOT NULL, config TEXT NOT NULL DEFAULT '{}', secret TEXT, updated_by INTEGER, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, last_sync_at TEXT, last_ok_at TEXT, last_error TEXT, last_day TEXT, PRIMARY KEY (brand_id, kind))`.
- The secret is sealed with `secrets.seal(value, \`connection:${brandId}:${kind}\`)`, so a sealed value cannot be moved to another brand or kind.

- [ ] **Step 1: Write the failing tests** in `engine/test/connections.test.js` (same header pattern as `test/downloads.test.js`; set `ENGINE_SECRET_KEY` to a 32-byte base64 value before importing):
  - `saves an App Store connection and never returns the secret`: `saveConnection(1, 'asc', { config: { issuer_id: 'i', key_id: 'k', vendor_number: 'v', app_apple_id: '123' }, secret: 'PEM' })`; `getConnection(1, 'asc').hasSecret === true`; `JSON.stringify(getConnection(1, 'asc'))` does not contain `'PEM'`; `secretOf(1, 'asc') === 'PEM'`; the raw `secret` column starts with `'enc:v1:'`.
  - `an empty secret keeps the stored one`: save again with `secret: ''` → `secretOf(1, 'asc') === 'PEM'`.
  - `brands do not see each other`: after the save above, `getConnection(2, 'asc') === null` and `secretOf(2, 'asc') === null` (insert brand 2 in `brands` first).
  - `a sealed secret moved to another brand cannot be opened`: copy brand 1's `secret` column into brand 2's row → `secretOf(2, 'asc')` throws `SecretError`.
  - `refuses Google Play and unknown fields`: `saveConnection(1, 'play', {...})` and `saveConnection(1, 'asc', { config: { foo: 1 } })` throw.
  - `posthog defaults fill the empty fields`: save posthog with only `project_id: '198715'` → `config.install_event === 'Application Installed'`, `config.host === 'https://eu.posthog.com'`.
  - `health`: no sync → `'never'`; `recordSync(..., { ok: true })` now → `'ok'`; checked 37 hours later → `'stale'`; `recordSync(..., { ok: false, error: 'x' })` → `'failing'` and `lastError === 'x'`.
- [ ] **Step 2: Run** `node --test --import ./test/setup.js test/connections.test.js` from `engine/`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `lib/connections.js` and the `lib/brand.js` changes per the Interfaces block.
- [ ] **Step 4: Run** the test file, then `npm test`. Expected: PASS, including `brand-migrate.test.js`.
- [ ] **Step 5: Commit** `git commit -m "Growth: per-brand connections with sealed keys"`

---

### Task 2: App Store Connect client

**Files:**
- Create: `engine/lib/asc.js`
- Test: `engine/test/asc.test.js`

**Interfaces:**
- Consumes: nothing from earlier tasks (pure, with `fetch` injectable).
- Produces:
  - `ascToken({ issuerId, keyId, privateKey }, now = new Date()) -> string`: an ES256 JWT. Header `{ alg: 'ES256', kid: keyId, typ: 'JWT' }`; payload `{ iss: issuerId, iat, exp: iat + 1200, aud: 'appstoreconnect-v1' }`. Sign with `crypto.sign('sha256', data, { key, dsaEncoding: 'ieee-p1363' })`.
  - `normalizeKey(text) -> string`: a PEM with `-----BEGIN PRIVATE KEY-----` lines; accepts the body alone, `\r\n`, spaces.
  - `FIRST_DOWNLOADS = ['1', '1F', '1T', 'F1']`: Apple's product types for a first-time download (iPhone, universal, iPad, Mac). Updates (`7*`) and re-downloads (`3*`) are not downloads.
  - `fetchSalesDay(conn: { issuerId, keyId, privateKey, vendorNumber }, day: 'YYYY-MM-DD', { fetch = globalThis.fetch, now } = {}) -> Promise<{ rows: object[] } | { none: true }>`. GET `https://api.appstoreconnect.apple.com/v1/salesReports` with `filter[frequency]=DAILY`, `filter[reportType]=SALES`, `filter[reportSubType]=SUMMARY`, `filter[version]=1_1`, `filter[vendorNumber]`, `filter[reportDate]=day`, header `Authorization: Bearer <token>`, `Accept: application/a-gzip`. 200 → gunzip and parse the tab-separated text into objects keyed by its header row. 404 → `{ none: true }`. Any other status → throw `AscError` with `status` and Apple's `errors[0].detail` (never the token).
  - `downloadsOf(rows, appAppleId) -> number`: the sum of `Units` over rows whose `Apple Identifier` equals `appAppleId` and `Product Type Identifier` is in `FIRST_DOWNLOADS`.
  - `class AscError extends Error { status }`

- [ ] **Step 1: Write the failing tests** in `engine/test/asc.test.js`. Generate a key pair in the test with `crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })`.
  - `the token verifies with the public key and carries Apple's claims`: split the JWT, verify the signature with `crypto.verify('sha256', ..., { key: publicKey, dsaEncoding: 'ieee-p1363' })` → true; payload `aud === 'appstoreconnect-v1'`, `exp - iat === 1200`; header `kid` is the key id.
  - `normalizeKey accepts the body alone and Windows line ends`: strip BEGIN/END lines from the PEM and join with `\r\n` → `ascToken` still verifies.
  - `downloadsOf counts first downloads of this app only`: rows `[{Apple Identifier:'123', Product Type Identifier:'1', Units:'5'}, {…'123','7','9'}, {…'123','3F','2'}, {…'999','1','4'}, {…'123','1F','1'}]` → `6`.
  - `a 200 report is gunzipped and parsed`: stub fetch returns `zlib.gzipSync('Provider\tApple Identifier\tProduct Type Identifier\tUnits\nAPPLE\t123\t1\t3\n')` with status 200 → `rows.length === 1` and `downloadsOf(rows, '123') === 3`; the stub saw `filter[reportDate]=2026-11-02` and a `Bearer` header.
  - `404 means no sales that day`: stub status 404 → `{ none: true }`.
  - `401 throws AscError without the token`: stub 401 with `{ errors: [{ detail: 'Authentication credentials are missing or invalid.' }] }` → rejects with `AscError`, `status === 401`, and the message contains Apple's detail and does not contain `'Bearer'`.
- [ ] **Step 2: Run** `node --test --import ./test/setup.js test/asc.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** `lib/asc.js` per the Interfaces block.
- [ ] **Step 4: Run** the file, then `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Growth: App Store Connect sales report client"`

---

### Task 3: PostHog client

**Files:**
- Create: `engine/lib/posthog.js`
- Test: `engine/test/posthog.test.js`

**Interfaces:**
- Produces:
  - `hogql(conn: { host, projectId, apiKey }, query: string, { fetch } = {}) -> Promise<any[][]>`: POST `${host}/api/projects/${projectId}/query/` with body `{ query: { kind: 'HogQLQuery', query } }`, header `Authorization: Bearer <apiKey>`; returns `results`. Non-200 → throw `PosthogError` with `status` and PostHog's `detail` (never the key).
  - `eventName(v) -> string`: accepts `/^[\w $.:-]{1,100}$/` and returns it quoted for HogQL; anything else throws (the event names come from the Connections form).
  - `dailyFunnel(conn: { host, projectId, apiKey, installEvent, activationEvent }, from: 'YYYY-MM-DD', until: 'YYYY-MM-DD', { fetch } = {}) -> Promise<{ day, installs, activated }[]>`. A person's install day is their first `installEvent`. They are activated when their first `activationEvent` after that install falls within 7 days of it. Days are UTC (the FeedMe project's timezone). The query:

```sql
SELECT toDate(i.t) AS day, count() AS installs,
       countIf(a.t IS NOT NULL AND a.t >= i.t AND a.t <= i.t + INTERVAL 7 DAY) AS activated
FROM (SELECT person_id, min(timestamp) AS t FROM events WHERE event = {install} GROUP BY person_id) AS i
LEFT JOIN (SELECT person_id, min(timestamp) AS t FROM events WHERE event = {activation} GROUP BY person_id) AS a
  ON a.person_id = i.person_id
WHERE i.t >= toDateTime({from}) AND i.t < toDateTime({until}) + INTERVAL 1 DAY
GROUP BY day ORDER BY day
```

- [ ] **Step 1: Write the failing tests:**
  - `dailyFunnel sends one HogQL query and maps the rows`: stub fetch returns `{ results: [['2026-11-01', 4, 1], ['2026-11-02', 2, 0]] }` → `[{ day: '2026-11-01', installs: 4, activated: 1 }, { day: '2026-11-02', installs: 2, activated: 0 }]`; the stub saw `/api/projects/198715/query/`, `kind: 'HogQLQuery'`, the quoted event names and `Bearer` auth.
  - `eventName refuses a quote or a semicolon`: `eventName("x'; DROP")` throws.
  - `a 403 throws PosthogError without the key`: stub 403 with `{ detail: 'permission denied' }` → `status === 403`; the message does not contain the key.
- [ ] **Step 2: Run** `node --test --import ./test/setup.js test/posthog.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** `lib/posthog.js`.
- [ ] **Step 4: Run** the file, then `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Growth: PostHog HogQL client and the daily install funnel"`

---

### Task 4: The sync, the brand's goal, and the scheduler

**Files:**
- Create: `engine/lib/growth-sync.js`
- Modify: `engine/lib/downloads.js` (brand-aware `summary`, `goalFor`/`setGoal`, `upsertDay`; keep the table)
- Modify: `engine/lib/scheduler.js` (`tick` runs the sync every 6 hours; `status` reports it)
- Modify: `engine/lib/measure.js` (the `downloads` row reads FeedMe's rows only, `brand_id = ?`; see Task 6 for its wording)
- Modify: `engine/lib/r16-data.js` (`tonight.downloads` and `downloadDays` name `brand_id`; the full `growth` object comes in Task 7)
- Test: `engine/test/growth-sync.test.js`; update `engine/test/downloads.test.js`

**Interfaces:**
- Consumes: Task 1 (`getConnection`, `secretOf`, `recordSync`, `listConnections`), Task 2 (`fetchSalesDay`, `downloadsOf`, `AscError`), Task 3 (`dailyFunnel`, `PosthogError`).
- Produces:
  - In `lib/downloads.js`: `goalFor(brandId) -> { target, from, until }` (reads `brand_settings` key `growth_goal`; falls back to `GOAL`); `setGoal(brandId, { target, from, until })` (validates: whole number 1–1e6, real days, `from <= until`); `upsertDay(brandId, day, { downloads }, source)` (writes `daily_downloads` with `source`, `entered_by` NULL; the latest pull wins); `summary({ brandId = FEEDME_BRAND_ID, now, goal = goalFor(brandId) })` (every query names `brand_id`; `missing` keeps its meaning: past days with no row).
  - `GOAL` becomes `{ target: 500, from: '2026-11-01', until: '2026-11-30' }` (decision 7). `lib/next.js` `GOALS.downloads` reads `goalFor(FEEDME_BRAND_ID)` instead of its hard-coded October values.
  - New table `daily_app_events (brand_id INTEGER NOT NULL REFERENCES brands(id), day TEXT NOT NULL, installs INTEGER NOT NULL, activated INTEGER NOT NULL, pulled_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (brand_id, day))`, made in `lib/growth-sync.js`.
  - `syncAsc(brandId, { now = new Date(), fetch } = {}) -> Promise<{ days: number }>`: pulls each day from the goal's `from` (at most 35 days back) to `ptToday(now) − 1`, skipping days that already have an `asc` row and are older than 3 days (Apple can revise the last few). `{ none: true }` → 0 for days at least 2 days old in Pacific time; for newer days, no row. Records the sync (`lastDay` = newest day written). On `AscError` → `recordSync(..., { ok: false, error })` and rethrow.
  - `ptToday(now) -> 'YYYY-MM-DD'`: today in `America/Los_Angeles` (Apple's report day).
  - `syncPosthog(brandId, { now, fetch } = {}) -> Promise<{ days }>`: `dailyFunnel` from goal `from` (at most 35 days back) to today UTC; upserts `daily_app_events` (re-pulls everything in range, because activation keeps changing for 7 days).
  - `syncBrand(brandId, opts) -> Promise<{ asc?, posthog?, errors: string[] }>`: runs each connected kind; one failing does not stop the other.
  - `syncAll(opts)`: every brand with at least one connection.
  - Scheduler: in `tick`, `last_growth_sync` every 6 hours → `syncAll()`; errors logged with `[schedule]`, never thrown.

- [ ] **Step 1: Write the failing tests** in `engine/test/growth-sync.test.js` (stub fetch by URL: `api.appstoreconnect.apple.com` → per-day reports from a map; `/query/` → funnel rows):
  - `pulls the goal's days and stores first downloads`: goal 1–30 Nov, now = 5 Nov 2026 18:00 UTC (Pacific 5 Nov) → rows for 1–4 Nov with the expected counts, `source = 'asc'`; `summary({ brandId: 1, now }).total` equals their sum.
  - `a 404 for an old day is 0, for yesterday it is no row`: 404 for every day → 1–3 Nov stored as 0, 4 Nov has no row.
  - `already-pulled old days are not fetched again, the last 3 are`: second run → the stub saw only the last 3 days.
  - `a failing key marks the connection failing and keeps the rows`: stub 401 → `health(getConnection(1, 'asc')) === 'failing'`; the earlier rows are still there.
  - `brand 2's sync writes brand 2's rows only`: connect brand 2 with app id `'999'` → brand 1's rows unchanged.
  - `posthog rows are upserted per day`: two runs with different numbers for the same day → one row, the newest numbers.
  - `one source failing does not stop the other`: ASC 401, PostHog OK → `daily_app_events` filled; `errors.length === 1`.
  - In `downloads.test.js`: replace the October 1,500 expectations with a goal set by `setGoal(1, { target: 1500, from: '2026-10-01', until: '2026-10-31' })`, so the existing summary tests keep their numbers. Delete the tests of the typing form (it goes in Task 6).
- [ ] **Step 2: Run** both test files. Expected: FAIL.
- [ ] **Step 3: Implement** `lib/growth-sync.js`, the `lib/downloads.js` and `lib/next.js` changes, and the scheduler hook.
- [ ] **Step 4: Run** both files, then `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Growth: pull App Store downloads and PostHog installs every 6 hours"`

---

### Task 5: The Connections page

**Files:**
- Create: `engine/routes/connections.js`
- Modify: `engine/server.js` (mount the router), the menu where `/downloads` is linked (`lib/html.js`) to add "Connections"
- Test: `engine/test/connections-page.test.js`

**Interfaces:**
- Consumes: Task 1 (`KINDS`, `listConnections`, `saveConnection`, `health`, `currentBrandId`), Task 4 (`goalFor`, `setGoal`, `syncBrand`).
- Produces:
  - `GET /connections` (`requireUser`): one card per kind: its fields; the secret as a password input that is always empty, with "Set" or "Not set" beside it; health (`never` / `ok` / `stale` / `failing` with `lastError`), last synced time, newest day. Google Play shows "Coming when the Android app is out" and no form. Then the goal card (target, from, until). Each card says where to find each value (copy below).
  - `POST /connections/:kind` and `POST /connections/goal` (`requireUser`, `requireAdmin`): save, then redirect with `ok`/`err` like `routes/posting.js` does.
  - `POST /connections/sync` (`requireUser`, `requireAdmin`): `await syncBrand(currentBrandId(req))`, redirect with what was pulled or the errors.
- Where-to-find copy (exact):
  - App Store Connect: "Users and Access → Integrations → App Store Connect API → Team Keys. Make a key with the Finance or Sales access, download the .p8 once, and paste its text. The Issuer ID is above the list of keys. The vendor number is in Payments and Financial Reports. The Apple ID of the app is in App Information."
  - PostHog: "A personal API key with Query read access: Settings → Personal API keys. The project ID is in the address of the project (/project/<id>)."

- [ ] **Step 1: Write the failing tests** (sign in as in `downloads.test.js`):
  - `the page never contains a stored secret`: save asc with secret `'-----BEGIN PRIVATE KEY-----SECRET'` → `GET /connections` contains `'Set'` and not `'SECRET'`.
  - `saving with an empty secret keeps it`: POST the asc form with an empty `private_key` → `secretOf(1, 'asc')` unchanged.
  - `a non-admin cannot save`: sign in as user 2 if not admin (check `role` in `users`) → POST answers 403, nothing changes.
  - `the goal saves and Signal's summary follows it`: POST goal 500, 2026-11-01, 2026-11-30 → `summary({ brandId: 1 }).target === 500`.
  - `a failing source shows its reason`: `recordSync(1, 'asc', { ok: false, error: 'Authentication credentials are missing or invalid.' })` → the page shows that sentence.
- [ ] **Step 2: Run** the file. Expected: FAIL.
- [ ] **Step 3: Implement** the router; CSS only with `theme.css` tokens.
- [ ] **Step 4: Run** the file, then `npm test` (design detector included). Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Growth: Connections page for a brand's keys and goal"`

---

### Task 6: No more typing downloads

**Files:**
- Modify: `engine/routes/posting.js` (the `/downloads` page becomes read-only: each day, its number and its source; remove the form, `POST /downloads`, the "Type a day" and "Add" buttons; `downloadsCard` links to `/connections` when App Store Connect is not connected)
- Modify: `engine/routes/links.js` (`POST /signal/numbers.json` no longer takes `downloads`: a body with `downloads` answers 400 "Downloads come from App Store Connect now." when it is the only field, and is ignored next to account numbers; followers and vouchers stay)
- Modify: `engine/public/r16/spaces/signal.js`:
  - `tonight` block: remove the "Downloads in the FeedMe app" form (`data-sig-in="downloads"`); the account rows stay.
  - `byday` block: remove its "Downloads today" form and `data-sig-dl` handler (Task 7 redraws the block).
  - `routine` block: replace "Type the downloads from App Store Connect" with "App Store Connect is up to date" (true when the `asc` source is `ok`; it opens `/connections` otherwise).
  - `nights` block ("Typed here, night by night"): drop the downloads column.
  - The section line of Tonight and the `figures` sub-line stop saying "not typed": "not pulled yet" or "App Store Connect not connected".
- Modify: `engine/lib/measure.js`: the first row becomes `label: 'Downloads pulled'`, `got` = days with a row in the week, `line` from the asc connection's health ("Pulled from App Store Connect every 6 hours." / "Failing: <reason>" / "Connect App Store Connect."), `href: '/connections'`, `action: 'Open connections'`. Apple's last day is not out yet, so the week is green at 6 of 7 when the 7th is yesterday in Pacific time.
- Test: `engine/test/downloads.test.js`, `engine/test/links.test.js` (the `/signal/numbers.json` tests at lines ~126–136 expect `downloads` to be saved; change them to the new answers), and any test that posts to `/downloads` (`grep -rn "/downloads" engine/test`)

**Interfaces:**
- Consumes: Task 1 (`getConnection`), Task 4 (`summary`).
- Produces: nothing new. `downloads.save` and `downloads.remove` lose their routes; delete them if nothing else calls them (`grep -rn "downloads.save\|downloads.remove" engine`).

- [ ] **Step 1: Write the failing tests:**
  - `/downloads has no form any more`: `GET /downloads` contains no `<form` and no `Type a day`.
  - `POST /downloads is gone`: answers 404.
  - `without App Store Connect the card points to Connections`: no asc connection → the card's link is `/connections`.
  - `a pulled day shows its source`: `upsertDay(1, '2026-11-02', { downloads: 7 }, 'asc')` → the page shows `7` and `App Store Connect`.
  - `the Signal form cannot type downloads`: `POST /signal/numbers.json` with `{ downloads: '52' }` → 400; with `{ downloads: '52', accounts: { <id>: { followers: '10' } } }` → 200, the followers are saved and `daily_downloads` has no new row.
  - `what came back reads the pulled days`: 6 `asc` rows in the week and the asc connection `ok` → the `downloads` row of `week()` is green and links to `/connections`.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement** the removals.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Growth: downloads are pulled, never typed"`

---

### Task 7: Signal draws the growth data

**Files:**
- Modify: `engine/lib/r16-data.js` (add `growth`)
- Modify: `engine/public/r16/spaces/signal.js` (blocks `gauge`, `pace`, `byday` read `D.growth`; new blocks `sources` and `activated`; Android placeholder; `goal = M.goal || 1500` and the `downloads` figure read `D.growth` too, so the hero, KPIs, figures and section lines say 500 by 30 Nov)
- Test: `engine/test/r16-growth.test.js`
- Leave alone: the Links tab (`taps`, `linkrows`) from main. `byDay` adds the day's taps so the Downloads tab shows posts, taps and downloads on one timeline; per-link downloads stay on Links.

**Interfaces:**
- Consumes: Task 1 (`listConnections`, `health`, `currentBrandId`), Task 4 (`summary`, `daily_app_events`).
- Produces: `liveData(...).growth`:

```js
growth: {
  goal: { target, from, until },
  summary: { total, left, perDay, daysLeft, pace },                 // lib/downloads.js summary for the brand
  byDay: [[day, downloads | null, installs | null, activated | null, taps]], // every day of the goal up to today; null = not pulled; taps from link_clicks (0 is a real 0)
  posts: [[day, postsThatDay, viewsThatDay]],                       // board_units posted_on + metric_snapshots, same days
  activated: { total, rate },                                       // rate = activated / installs over the goal, null without installs
  sources: [{ kind, label, health, lastOkAt, lastError, soon }],    // asc, posthog, play (soon: true)
}
```

  `metrics.downloads` and `metrics.goal`/`goalDay` read the same numbers, so the Hub figures agree with Signal.
- In `signal.js`:
  - `gauge`: total toward `goal.target` by `goal.until`; with ASC not connected, the existing "unknown" gauge and the line "Connect App Store Connect to read downloads."
  - `byday`: bars of downloads per day; days with posts get a mark under the bar, with the views in the tooltip; null days drawn as gaps, not zeros.
  - `activated` (new): activated users and the rate, with the line "Started a checkout within 7 days of installing."
  - `sources` (new): one line per source: label, health in words ("Up to date", "Last data 2 days ago", "Failing: <reason>", "Not connected", "Coming"), link to `/connections`.
  - The Downloads tab lists `['gauge', 'pace', 'byday', 'activated', 'sources']`.

- [ ] **Step 1: Write the failing tests** for `liveData`:
  - `growth follows the brand's goal and pulled days`: goal 1–30 Nov, rows for 1–2 Nov, now 4 Nov → `byDay` has 4 entries; 3 and 4 Nov have `downloads === null`; `summary.total` is the sum.
  - `posts land on their day`: a posted board unit on 2 Nov with a metric snapshot of 1,200 views → `posts` holds `['2026-11-02', 1, 1200]`.
  - `sources say failing with the reason`: `recordSync(1, 'asc', { ok: false, error: 'bad key' })` → the asc source has `health === 'failing'` and `lastError === 'bad key'`; play has `soon === true`.
  - `the secret never reaches the data`: with a stored secret `'SECRET'`, `JSON.stringify(liveData())` does not contain it.
- [ ] **Step 2: Run** the file. Expected: FAIL.
- [ ] **Step 3: Implement** `growth` in `lib/r16-data.js` and the Signal blocks. Check the page in a browser against a local copy of the data (`/signal?tab=Downloads`), at phone width too.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Growth: Signal shows downloads, posts, activated users and source health"`

---

### Task 8: Docs and first live run

**Files:**
- Modify: `system/GROWTH-DASHBOARD.md` (a "How it works" section: tables, sync times, where each key comes from; tick what was built)
- Modify: `engine/lib/doctor.js` (list each brand's connections and their health, never values)

- [ ] **Step 1:** Add the doctor lines with a new test file `engine/test/doctor.test.js` (none exists yet): with an asc connection the doctor output names "App Store Connect: set" and contains no secret.
- [ ] **Step 2:** `npm test`. Expected: PASS. Commit.
- [ ] **Step 3:** Push the branch and open the PR into `main`. Paste the keys on staging and on production in the same hour the deploy lands, because Task 6 removes downloads typing. On staging (after the PR is merged), paste FeedMe's App Store Connect key and the PostHog key on `/connections`, press "Sync now", and compare 1–3 Nov with App Store Connect's own numbers. Record the result in `system/GROWTH-DASHBOARD.md`.

---

## Later steps (outline only; detailed when they start)
- **4. FeedMe app changes** (FeedMe code base, not this repo): TikTok Business SDK on iOS (App ID 7702011488753074196, with the init call the email omits) and Android when it ships; the TikTok Pixel on the web app behind cookie consent, renamed from "Dummi", with sign-up events; the "Where did you hear about us?" sign-up question sent to PostHog as a person property; `feed checkout_handoff_started` on Android and the web. The `ct=` links themselves are done in Vetto (`/links`, PR #192); what is left is a person pasting each `/go/<code>` address into each TikTok bio.
- **4b. Vetto reads the attribution:** the sign-up answer from PostHog as a breakdown on Signal; App Store campaign (`ct=`) numbers through the App Store Connect Analytics Reports API (asynchronous report requests: its own client), written into the existing `ct_downloads` table with `source = 'asc_api'`, so the weekly CSV on `/links#downloads` stops being needed. It reuses the `asc` connection, but Apple may need a key with more access for Analytics Reports than for Sales reports (open question in `system/GROWTH-DASHBOARD.md`).
- **5. Google Play:** a `play` connection (service account JSON), installs from the Play Console reports bucket, the same `daily_downloads` with `source = 'play'` and a platform column.
- **6. Client report:** a read-only, shareable view of one brand's Signal growth data for a period.
- **Also:** "Numbers to type tonight" still asks for posts and views per account. Replace them with pulled numbers where an account is connected to TikTok (`lib/posted.js` already pulls views).
