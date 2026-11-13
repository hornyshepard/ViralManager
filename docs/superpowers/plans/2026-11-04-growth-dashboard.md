# TikTok Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Vetto shows each brand's TikTok performance on one page, organic and paid, pulled from TikTok's APIs with nothing typed. The page answers one question (decision 31): "How is our TikTok content performing, and which pieces should we make more of or stop?"

**Spec:** `system/GROWTH-DASHBOARD.md`, decisions 30 onward and the sections "Research for the pivot" and "What Vetto already has on TikTok for Business". Read it first. Decisions 1-29 were about FeedMe installs; decision 30 replaced them.

**Rewritten 13 Nov 2026** for the pivot (decision 35). The App Store and PostHog plan of 4-9 Nov is in git history (commit fbe1c5b and earlier); its dropped tasks are listed at the end.

**Architecture:**
- **Version 1 works without Business accounts.** The brand's TikTok accounts stay as they are (personal or creator; the music reason is in the spec). Organic numbers come from the Display API the engine already uses (`lib/tiktok.js`). When an account is a Business account and connected through TikTok for Business, the richer Business API numbers are used for it instead. Metrics a source cannot give are `null` and labelled, never 0.
- **Connections.** One table, `brand_connections`, per brand and kind: `tiktok_ads` (advertiser token, Marketing API) and `tiktok_business` (TikTok Business account tokens, Organic API). Tokens come from TikTok's own sign-in pages, never pasted, and are sealed with `lib/secrets.js`. App id and secret: Cloudflare secrets `TIKTOK_BIZ_APP_ID`, `TIKTOK_BIZ_APP_SECRET`. Without them the engine runs these paths in demo mode with simulated answers.
- **Organic numbers.** Every video on each connected account (decision 38) in `tiktok_videos`, a snapshot per pull in `tiktok_video_snapshots`, each account's day in `tiktok_account_days`.
- **Paid numbers.** `lib/tiktok-ads.js` `pullReport` is built: one row per ad per day in the existing `paid_ad_days`, `source = 'api'`, with new video columns.
- **The page.** `/tiktok`, its own page (decision 36), and a Hub card. `lib/tiktok-dashboard.js` turns rows into what the page draws, as pure functions. The views-per-month target is set on the page, per brand (decision 42).
- Every function takes a `brandId`. No brand name, handle or account id in code (decision 44). Routes get the brand from `membershipOf(req.user, req.session)` (`lib/onboarding.js`), the same as `routes/onboarding.js`.

**Tech Stack:** Node 24 (built-in `fetch`, `crypto`), Express, SQLite (`lib/db.js`, `addColumn` for new columns), `node --test`. No new dependency.

## Global Constraints
- Node >= 24; no new npm dependency.
- English in code and UI. Match the surrounding code: comment density, a header comment per file saying what it is and who reads it.
- Every new table is listed in `engine/lib/brand.js` (`BRAND_TABLES`) and has `brand_id`. `test/brand-migrate.test.js` fails otherwise. Every query on a brand table names `brand_id`.
- A token or secret is never sent to the browser, never logged, never in an error message.
- Unknown is never shown as zero.
- New CSS uses the tokens of `engine/public/theme.css` only (`DESIGN.md`); `npm test` has a design detector. Read `PRODUCT.md` and `DESIGN.md` before any UI.
- No paid call. Every TikTok read used here is free. Nothing creates, changes or spends in an ad account.
- Tests never reach the network: they stub `globalThis.fetch` (see `test/setup.js`).
- Facts about TikTok's Business endpoints that `system/TIKTOK-ADS.md` marks verified may be used as they are. Field names it does not confirm are kept in one map per client with a `// unconfirmed` comment, so a fix is one line.
- Do not start the engine as the live app (AGENTS.md). Tests and a throwaway port with a copy of the data only.
- Run all tests with `npm test --prefix engine`. Commit after each task.

## Review Focus
1. Brand isolation: brand 2 never reads or overwrites brand 1's tokens, videos, snapshots, ad days or target.
2. A revoked or expired token, or TikTok answering an error (also inside a 200 answer) → the connection shows "failing" with a readable reason; the page shows the source as failing, never zeros.
3. A metric the account's source cannot give is null and labelled, not 0.
4. Boosted posts (a video that is also the `post_id` of a paid ad) are flagged and left out of organic medians.
5. Pulling twice does not double anything: snapshots are per pull, paid days upsert on `(platform, ad_id, day)`, account days on `(brand_id, account, day)`.
6. Demo mode never calls TikTok and the page says "demo data".

## Waves
- **Wave 1:** Task 1.
- **Wave 2:** Tasks 2, 3, 4, 6 in parallel (different files; all read the Task 1 schema).
- **Wave 3:** Task 5, then Task 7.
- **Then** Task 8 and one PR into `main`.
- One agent per task, a review after each, the full `npm test` between waves, a final review of the branch.
- When an agent finds the plan wrong, it fixes the plan, logs the change in `system/GROWTH-DASHBOARD.md` as "made by the agent, needs Toyesh's review", and goes on.

---

### Task 1: Schema and per-brand TikTok for Business connections

**Files:**
- Create: `engine/lib/connections.js`, `engine/lib/tiktok-store.js` (tables plus small read/write helpers), `engine/routes/connections.js` (sign-in starts and callbacks)
- Modify: `engine/lib/brand.js` (`BRAND_TABLES`), `engine/lib/config.js` (`TIKTOK_BIZ_APP_ID`, `TIKTOK_BIZ_APP_SECRET`; `modes.tiktokBiz` = `'real'` when both set, else `'demo'`, like `modes.tiktok`), route mounting.
- Test: `engine/test/connections.test.js`, `engine/test/tiktok-store.test.js`

**Tables:**
- `brand_connections (brand_id, kind, config TEXT JSON, secret TEXT sealed, updated_by, updated_at, last_sync_at, last_ok_at, last_error, PRIMARY KEY (brand_id, kind))`. `tiktok_ads`: config `advertiser_ids`, secret the advertiser token. `tiktok_business`: config one entry per authorised account (`open_id`, `display_name`, `expires_at`), secret JSON of each account's access and refresh token.
- `tiktok_videos (brand_id, video_id, account_ref, created_at, duration_s, caption, share_url, format, production_id NULL, boosted DEFAULT 0, first_seen_at, PRIMARY KEY (brand_id, video_id))`. `account_ref` names either a `tiktok_accounts` row (Display API) or a Business `open_id`.
- `tiktok_video_snapshots (id, brand_id, video_id, taken_at, source 'business'|'display'|'demo', views, likes, comments, shares, saves, reach, avg_watch_s, completion_rate, for_you_share)`; every metric nullable.
- `tiktok_account_days (brand_id, account_ref, day, source, followers, followers_gained, followers_lost, profile_views, video_views, likes_total, PRIMARY KEY (brand_id, account_ref, day))`.
- `brand_targets (brand_id, metric, month 'YYYY-MM', target INTEGER, set_by, set_at, PRIMARY KEY (brand_id, metric, month))`.

**Interfaces:**
- `connections.js`: `saveConnection(brandId, kind, { config, secret }, userId)`, `getConnection(brandId, kind)` (never the secret), `listConnections(brandId)`, `secretOf(brandId, kind)`, `recordSync(brandId, kind, { ok, error })`, `health(conn, now) -> 'never'|'ok'|'stale'|'failing'` (stale after 36 h). Seal with field `connection:${brandId}:${kind}` so a sealed value cannot move to another brand.
- Sign-in per `system/TIKTOK-ADS.md`: `GET /connections/tiktok-ads/start` → advertiser authorisation page; `/callback?auth_code&state` → `POST /open_api/v1.3/oauth2/access_token/` → save. `GET /connections/tiktok-business/start` and `/callback` → the TikTok-account flow (`/tt_user/oauth2/token/`, 24 h token, one-year refresh). `state` is signed, single-use, names brand and user. Only a brand owner may connect. In demo mode the start routes save a demo connection and redirect back.
- `tiktok-store.js`: `upsertVideo`, `addSnapshot`, `upsertAccountDay`, `markBoosted`, `setTarget`, `getTarget`, all taking `brandId` first.

- [ ] Failing tests first: no secret ever returned; brands isolated; a sealed secret copied to another brand cannot be opened; `health` states; reused or foreign `state` refused; non-owner refused; demo start makes no fetch. Implement, `npm test` green (including `brand-migrate.test.js`), commit.

### Task 2: Organic pull

**Files:** create `engine/lib/tiktok-organic.js`, test `engine/test/tiktok-organic.test.js`. Reads `lib/tiktok.js`; do not change its posting code.

`pullOrganic(brandId, { now, fetch }) -> { accounts, videos, snapshots, errors }`:
- Display API accounts (this brand's `tiktok_accounts`): `video.list` paged to the end → videos and snapshots with views, likes, comments, shares only (rest null). Followers from `user.info.stats` only when the token's scope includes it; else null. Add `user.info.stats` to the requested scopes so the next sign-in asks for it (decision 39).
- Business accounts (connection `tiktok_business`): account info and per-day followers gained and lost, profile views → `tiktok_account_days`; every video paged → richer snapshots. Refresh an expired 24 h token once and save it sealed; a failed refresh marks the connection failing and keeps earlier data. Data lags 24-48 h; never fill gaps.
- A video whose id equals a production's `tiktok_video_id` gets that `production_id`.
- Demo mode: deterministic simulated accounts with 30 days of videos and snapshots, `source = 'demo'`.

- [ ] Tests with stubbed fetch: all pages read; Display snapshots have null reach; refresh once and save; refresh failure; production link; brand isolation; demo makes no fetch. Implement, test, commit.

### Task 3: Paid pull

**Files:** modify `engine/lib/tiktok-ads.js` (`pullReport`, `enabled`) and `engine/lib/paid.js` (nullable columns via `addColumn`: `reach`, `video_views`, `video_watched_2s`, `video_watched_6s`, `avg_play_s`, `follows`, `profile_visits`, `likes`, `shares`, `comments`); test `engine/test/tiktok-ads-report.test.js`.

`pullReport(brandId, { days = 28, now, fetch })`: for each advertiser id in the brand's `tiktok_ads` connection, `GET /open_api/v1.3/report/integrated/get/` (`report_type=BASIC`, `data_level=AUCTION_AD`, `dimensions=["ad_id","stat_time_day"]`, paged) → `paid.save(rows, { source: 'api' })`. The last 3 days are pulled again every time. Ads whose `post_id` is a known video → `markBoosted`. `ad-launch.js` stays on `ENGINE_TIKTOK_ADS_TOKEN` (out of scope). Demo mode: simulated ads for the demo videos.

- [ ] Tests: right parameters, token only in the header; a second pull updates, never duplicates; missing fields are null; boosted marking; a TikTok error code in a 200 answer is an error. Implement, test, commit.

### Task 4: The target

**Files:** create `engine/routes/tiktok.js` with only `POST /tiktok/target.json { month, views }` for now; test `engine/test/tiktok-target.test.js`.
- Owners and editors only; a missing, negative or non-integer number is a 400 with a sentence. No target is `null`; no default number in code.

- [ ] Tests: set, read back, change; viewer gets 403; another brand untouched. Implement, test, commit.

### Task 6: The numbers (pure)

**Files:** create `engine/lib/tiktok-dashboard.js`; test `engine/test/tiktok-dashboard.test.js`. Pure functions over rows, plus one thin `load(brandId, window, now)`.

- Window `7d` (default), `28d`, `all`; tiles also give the previous equal period.
- Organic tiles: views, reach, net followers, profile views, engagement rate = (likes + comments + shares) / views, saves per 1,000 views. Each `{ value, previous, change }`, null when the source does not give it.
- Daily series: views per day (from snapshot deltas, clamped at 0 and flagged when TikTok corrects down), followers gained and lost.
- Post table: views, reach, share rate, engagement rate, saves per 1,000 views, average watch time, completion, For You share, `score` = views at 48 h ÷ the account's exponentially weighted median of earlier posts' 48 h views per format (half weight at about 20 posts), `label` hit (≥ 1.25×), miss (≤ 0.8×), else normal; null with "too new" before 48 h or with fewer than 5 earlier posts. Boosted videos are labelled and left out of medians. Filter: all videos or Vetto's pieces only.
- Paid tiles: spend, impressions, CPM, cost per 1,000 video views, hook rate = 2 s views / impressions, 6 s rate.
- Target: this month's target, views so far, views per day still needed; null with no target.
- `sources`: each connection's health and last update; whether demo data is shown.

- [ ] Tests with hand-made rows: 48 h value from the snapshot nearest 48 h, not the latest; EW median per format; thresholds; boosted excluded; null propagation; period edges; negative deltas; target pace on the last day of a month. Implement, test, commit.

### Task 5: Scheduler

Modify `engine/lib/scheduler.js`: every 6 hours, for every brand with a connection or a TikTok account (or demo mode), `pullOrganic` then `pullReport`, each recording its sync. One brand's failure does not stop the others. The existing `posted.pullAll` stays. Test it.

### Task 7: The page `/tiktok` and the Hub card

Files: `engine/routes/tiktok.js`, the page front end (follow the round 16 dashboards: `routes/dashboards.js`, `public/r16/`), the Hub card, route tests.
- Sections: target and pace (with the form to set it; with no target the page asks for one); organic tiles; daily charts; post table with hit/miss labels and the "Vetto's pieces only" filter; paid tiles; sources with health and "Connect TikTok for Business" buttons (owners only); window switch; "demo data" banner.
- Hub card: this week's views against last week and the top post, linking to `/tiktok`.
- Read `PRODUCT.md` and `DESIGN.md` first; no hand-typed colour, size or space.

### Task 8: Docs and PR
- `system/GROWTH-DASHBOARD.md`: a "How it works" section; tick what was built.
- `system/CLOUDFLARE.md`: `TIKTOK_BIZ_APP_ID`, `TIKTOK_BIZ_APP_SECRET`.
- `engine/lib/doctor.js`: each brand's connections and health, never values.
- Note for later: move `ad-launch.js` to the brand's `tiktok_ads` connection.
- Push the branch, open the PR into `main`. After merge: the demo page on staging; then, once the app is approved and the secrets set, connect the accounts and compare a week with TikTok's own analytics.

---

## Dropped by decision 30 (the 4-9 Nov plan)
App Store Connect client, PostHog client, the downloads sync and goal, the Connections page for pasted keys, removing download typing from Signal and `/downloads`, Signal's growth block, the FeedMe app changes (SDK, Pixel, sign-up question), the App Store campaign pull, Google Play. The `ct=` tracked links and the per-link CSV on `main` stay as they are.
