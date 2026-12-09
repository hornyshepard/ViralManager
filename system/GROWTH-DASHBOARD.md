# Growth dashboard: App Store and TikTok

The dashboard that shows whether Vetto's TikTok content brings FeedMe installs, and which pieces do.
Owner: Toyesh. Status: pivoted on 13 Nov 2026 to a TikTok statistics dashboard (decision 30); the plan is being rewritten. Each decision is dated; the newest is last.

## What exists today (4 Nov 2026)
- Downloads: typed by hand each day from App Store Connect (`engine/lib/downloads.js`). Fields: store visits, downloads, sign-ups, vouchers. The goal was 1,500 by 31 Oct 2026.
- TikTok organic: views, likes, comments and shares per post, pulled every 6 hours (`engine/lib/posted.js`).
- TikTok paid: ad metrics (`engine/lib/paid-metrics.js`).
- Dashboards: the round 16 spaces; Signal is "What we measure" (`engine/routes/dashboards.js`).
- PostHog: the team's project tracks the FeedMe app only. Vetto (vetto.world) is not in it. Nothing in this repo uses PostHog.
- TikTok Events Manager: an app is registered for FeedMe ("feedmeplzthanks", 29 Oct 2026). The iOS SDK (`TikTokBusinessSDK`) is not installed yet.

## Decisions
**4 Nov 2026**
1. The dashboard is for (a) Dumitru and Alina, to see whether the FeedMe proof works, and (b) the content team, to choose which TikTok ideas to make more of or stop. One question: "Is our TikTok content driving FeedMe installs, and which pieces?"
2. A client report (c) comes later, when Vetto makes content for other clients. Noted only; nothing is built for it now.
3. Targets stay ambitious on purpose ("we get what we demand"). The number for November is still open.
4. TikTok organic and paid are shown as separate lines, each with its own cost per install.
5. First version shows TikTok and downloads side by side over time. True attribution comes after (Toyesh is a FeedMe developer, so the app can change).
6. PostHog: green light to add what is needed. The PostHog MCP is being added.

7. November target: **500 downloads** (about 70 so far). Shown also as downloads per day still needed.
8. The dashboard lives in Vetto, per brand: it must work for every app Vetto powers, with a switch between brands. Vetto is already multi-brand (stages S1 and S2, FeedMe is brand 1). PostHog is one source, read through its API.
9. Organic TikTok is attributed with (a) a "Where did you hear about us?" question at FeedMe sign-up and (b) App Store campaign links (`ct=`) on every TikTok bio and link. Per-post voucher codes come later.
10. No typing by hand. Downloads come from the App Store Connect API (and Google Play for Android). The manual form on Signal and `/downloads` goes away.
11. Headline: downloads. Next to it: activated users (definition still open).
12. FeedMe runs on iOS, Android and the web. Toyesh puts the TikTok SDK (iOS, and Android) and the TikTok Pixel (web) into the FeedMe code base.

13. Scope now: the App Store only. Android gets a placeholder (the app is still being built). Web sign-ups wait too.
14. The near-zero November installs are real: ads start once Vetto is fully working. The dashboard still shows when each source last sent data.
15. Activated user = started a checkout within 7 days of installing (`feed checkout_handoff_started`; add it on Android and the web when they matter).
16. Each brand's keys are stored in Vetto's database, encrypted, with one master key as a Cloudflare secret. Each brand has a Connections page where a key is pasted once and never shown again.
17. Build order: (1) App Store Connect API pull, which removes the manual form; (2) PostHog pull per brand; (3) the Signal view: downloads against the target, TikTok posts on the same timeline, activated users, and when each source last updated; (4) FeedMe app changes (TikTok SDK and Pixel, the "where did you hear about us?" question, campaign links), alongside; (5) Google Play; (6) the client report.
18. Work goes on the branch `toyesh`; a PR into `main` comes later.

19. How we build it: one implementation plan (`docs/superpowers/plans/2026-11-04-growth-dashboard.md`), detailed for steps 1–3 and outlined for 4–6. It is a living document: when the work teaches us something, the plan changes first, then the code. Steps 1–3 run with subagent-driven development (a fresh agent per task, a review after each) in the session that made these decisions. Steps 4–6 get their detail when they start.

**9 Nov 2026**
20. The work moves to the branch `claude/tiktok-appstore-dashboard-dd9c37`, which starts from `main` (73282d3) with the two planning commits on top. `toyesh` was 7 commits behind `main` and is left as it is.
21. Main's measuring loop (PR #192) stays as it is: tracked links (`/go/<code>`), taps per link, and the weekly Campaigns CSV for downloads per link. The dashboard builds on it, and Tasks 4, 6 and 7 of the plan were rewritten for it. Decision 9(b), campaign links, is done on Vetto's side. A person still has to paste each link into each TikTok bio.
22. "No typing by hand" (decision 10) also covers the two places main added: the Signal evening form (`POST /signal/numbers.json`) and the Downloads tab's own field. Followers and vouchers stay typed. The per-link CSV stays until step 4b pulls it from the API. The keys are pasted on staging and production in the same hour that the deploy lands, so no day goes without a source.

**13 Nov 2026** (agreed in a grilling of the build order)
23. The build runs in three waves, not task by task: Tasks 1, 2 and 3 together, then Task 4, then 5, 6 and 7 (6 and 7 one after the other, since both edit `signal.js`). Then Task 8. One PR at the end.
24. One agent per task, a review after each, and a final review of the whole branch, all run from one session. The full `npm test` runs between waves.
25. When an agent finds the plan wrong: if Toyesh is there, it stops and reports. If the run is unattended, it fixes the plan, logs the change here as "made by the agent, needs Toyesh's review", and goes on. The only hard stop is pasting the real keys.
26. Task 8 splits in two. Before the PR: the doctor lines, the docs, and a local run with the real keys. After the merge: the keys on staging, a check, then production.
27. Task 6 (no typing downloads) stays in the same PR. The PR is merged only when the keys exist and the local run is green.
28. Toyesh makes all the keys. The App Store Connect key gets the Sales role only; if step 4b needs more access, a second key is made then.
29. The branch has `main` up to f9755ed (13 Nov). ffmpeg is installed on the Mac, so the full test suite runs (887 pass, 0 fail).
30. Pivot: the work moves away from FeedMe in particular. What matters is a dashboard of the TikTok statistics, as part of the main app. App Store, PostHog and install attribution are out of scope for now. Which earlier decisions still hold is being reviewed; the plan is rewritten before any build starts.
31. The dashboard answers one question: "How is our TikTok content performing, and which pieces should we make more of or stop?" It is for the content team and for Dumitru and Alina. Account growth shows as a trend on the same page.
32. It covers every brand Vetto runs content for, with the brand switch of decision 8. FeedMe is brand 1 like any other.
33. Paid TikTok is in version 1, next to organic, as separate lines (decision 4). How the paid numbers get in is still open (the TikTok Marketing API is the likely way; the setup steps are being researched).
34. No installs on this dashboard: no App Store line, no downloads target. Nothing that exists today (Signal's downloads form, the per-link CSV) is removed.
35. The plan `docs/superpowers/plans/2026-11-04-growth-dashboard.md` is rewritten in place. Tasks that drop out are kept as a short list marked "dropped by decision 30".
36. The dashboard is its own new page for now, with a summary card on the Hub (this week's views, the top post). It may be merged into Signal later. Signal stays as it is.
37. As automated as possible: everything comes from the APIs, nothing is typed. Typing stays only as a fallback where no API gives the number.
38. Every video on each connected account is pulled, not only the posts Vetto made. Vetto's pieces are marked, and the ranking can be filtered to them.
39. Followers and account totals are pulled with the `user.info.stats` permission. Each account signs in to TikTok again once.
40. Headline: organic views (last 7 days against the 7 before) and follower change; paid spend and cost per 1,000 views; pieces ranked by share rate. The final metric list waits for research on what similar dashboards track.
41. Time window: the last 7 days by default, with a switch for 28 days and "since start".
42. The target is views per month, per brand. Vetto's users set and change it on the dashboard page; it is stored per brand, never written in the code. With no target set, the page asks for one.
43. The build starts now, against demo data (the engine's demo mode), without waiting for TikTok's app reviews, the keys or the Business-account switch.
44. The code is brand-generic. FeedMe is only the first brand: no brand name, account handle, ad account or Business Center id in the code; everything is read per `brand_id`.
45. Version 1 does not need Business accounts. Organic numbers come from the Display API the engine already uses; an account that is a Business account and connected gets the richer Business API numbers. What a source cannot give shows as "needs a Business account", not 0.
46. Price, looked up 13 Nov 2026: switching an account to Business and using Business Center cost nothing; TikTok's own help pages state no fee for the API for Business, and third-party guides say only ad spend is paid. Not confirmed in TikTok's developer terms.
47. The plan was rewritten for the pivot (Tasks 1-8, waves 1-3). The build runs on its own branch cut from this one, and ends in one PR into `main`.

## Decisions made by the agent, needs Dumitru's review (13 Nov 2026)
Made during the build, without Toyesh. Each one changes or delays a decision above. Toyesh handed the review to Dumitru, who reviews them with the PR before he merges it.
48. The `user.info.stats` scope is asked only when `TIKTOK_REQUEST_STATS=1` is set (and `TIKTOK_SCOPES` is not). Default off. An unapproved scope can make every sign-in fail on production. So followers stay `null` until the app is approved, the flag is set, and each account signs in again. **This delays decision 39.**
49. Demo paid rows are written with source `demo`. The old Paid page (`lib/paid.js`: `ads()`, `hasData()`, `plan()`) leaves them out. Demo ad ids include the brand id.
50. Demo rows are used per kind of data, and only when the brand has no real row of that kind. A brand that moves to real data never keeps demo numbers.
51. A post is scored only from a snapshot within 24 h of its 48 h mark. Otherwise it has no 48 h value and no score.
52. Boosted posts get no score. **Dumitru to confirm** (the other choice: score them with their paid views removed).
53. On the Display API, `format` is `video` unless the source says photo or carousel. The API gives no format. On Display-only accounts the medians per format are one group.
54. The build branches of the second wave were squash-merged, one commit per task. A committed `node_modules` link was in two of them. The commit history is less fine.

### Not done / open
- The TikTok Business organic endpoints and field names, and the business OAuth fields, are unconfirmed. They are marked in code: the `FLOWS` map (`routes/connections.js`), the `BUSINESS` map (`lib/tiktok-organic.js`) and the `PULL_METRICS` map (`lib/tiktok-ads.js`). A fix is one line each.
- The old `lib/paid.js` readers are not scoped by brand. The old Paid page can show another brand's ads. The dashboard's own paid read is scoped. Follow-up PR.
- The UNIQUE key on `paid_ad_days` has no `brand_id`.
- `/tiktok` has no nav entry besides the Hub card. The Atlas TikTok tab still goes to `/connect`.
- Post dates show in UTC, not in the brand's time zone.
- OAuth state nonces are kept in memory. A restart in the middle of a sign-in asks the person to start again.
- The demo start (`/connections/.../start` in demo mode) is a GET that changes data.
- Later: move `ad-launch.js` from the global `ENGINE_TIKTOK_ADS_TOKEN` to the brand's `tiktok_ads` connection.
- After the merge: check the demo page on staging. Then, when the app is approved and the secrets are set, connect the accounts and compare one week with TikTok's own analytics.

## How it works (built 13 Nov 2026, branch `claude/tiktok-dashboard-build`)
The page is `/tiktok`. The Hub shows a summary card. Everything is stored per brand (`brand_id`).

**Built**
- [x] Per-brand connections for TikTok for Business (ads and organic) and a demo mode (Task 1)
- [x] Organic pull: Display API and TikTok for Business organic (Task 2)
- [x] Paid pull: Marketing API report (Task 3)
- [x] Views-per-month target per brand (Task 4)
- [x] The 6-hour scheduler pulls (Task 5)
- [x] The numbers: score, hit/miss, engagement, boosted (Task 6)
- [x] The `/tiktok` page and the Hub card (Task 7)
- [x] Doctor lines and these docs (Task 8)
- [ ] Not done: see "Not done / open" below.

**Data sources**
- Display API (Login Kit, `video.list`). Every public video of a connected account. Gives views, likes, comments, shares. No saves, no reach, no watch time. Followers come only with the `user.info.stats` scope (see decision 48).
- TikTok for Business, organic. For a brand that connected a Business account. Gives reach, saves, watch time and account days. A video that both APIs return is read from the Business numbers only.
- Marketing API report. Paid numbers per ad and day: spend, impressions, clicks, video views. The brand's advertiser connects once (`tiktok_ads`).

**Scheduler.** `lib/scheduler.js` runs the pulls every 6 hours while the app runs. It pulls each brand that has a connection or a TikTok account (ads only, organic only, or both). In demo mode (either TikTok mode is demo) it pulls every brand; a brand with no account and no connection writes nothing. A failed pull is logged and saved with a readable reason, never a token: a TikTok for Business or ads failure on its connection, a Display account failure on its `tiktok_accounts` row (`pull_error`, `pull_error_at`). The Display source then shows "failing" with that reason. The next good pull of the account clears it.

**Tables**
- `brand_connections`: one row per brand and kind (`tiktok_ads`, `tiktok_business`). The secret is sealed. Also the last sync time and the last error.
- `tiktok_videos`: one row per video.
- `metric_snapshots` (since 9 Dec 2026, phase 6 M1; before, `tiktok_video_snapshots`, kept unwritten): one row per video per pull, with `video_id`. The numbers are lifetime totals. The `source` is `business`, `display` or `demo` for this pull, and `tiktok` for the 6-hour pull of a piece's linked post, which the dashboard reads only for a video its own pull has no row of. The same table holds a piece's typed and imported numbers (`typed:<platform>`, `import:<platform>`), which the dashboard never reads.
- The clash rule (`engine/lib/db.js`, `pieceRows`): when both pulls read one post, each reader keeps its own pull. A piece's numbers (Signal, the goal view, Numbers) use the 6-hour pull, and the dashboard's rows only for a piece with no 6-hour row (Business before Display, never demo). The dashboard and the judges use the dashboard's rows, and the 6-hour pull's only for a video the dashboard has none of. Checkpoints use the 6-hour pull only.
- `tiktok_account_days`: one row per account per day (followers, profile views).
- `brand_targets`: the views target per brand and month.
- `paid_ad_days`: one row per ad per day (the table of the old Paid page).

**The numbers (as built, `lib/tiktok-dashboard.js`)**
- Views per day = the difference between two snapshots of a video. A drop in the total counts as 0 and the day is flagged.
- First pull per account: a video counts from 0 only if it was posted at or after the first pull of its account. Older videos start at their first known total.
- Engagement = (likes + comments + shares) / views.
- Saves are not part of engagement. They are shown apart, per 1,000 views, and only when the source gives them.
- The 48 h value of a post = its views in the snapshot nearest to 48 h after posting. The snapshot must be within 24 h of that mark. If not, the post has no 48 h value.
- Post score = the 48 h value / the weighted median of the 48 h values of earlier posts of the same account and format. The weight of a post halves every 20 posts back. Fewer than 5 earlier posts: no score.
- Hit = score of 1.25 or more. Miss = score of 0.8 or less. All others are normal. Too new or no data: no label, with a reason.
- Boosted = the post is the post of a paid ad. A boosted post gets no score and does not enter any median.
- Unknown is `null` and shows as "Not available". It is never 0.
- Demo or real, per kind of data (video snapshots, account days, paid days): demo rows are used only while the brand has no real row of that kind. The page shows "Demo data" only when demo rows were used.

**The page and the card.** `/tiktok` shows the target, organic tiles, a day-by-day view, the posts with their score, paid tiles and the sources with their health. The window is 7 days, 28 days or all. A filter shows only Vetto's pieces. The Hub card shows views this week against last week, and the top post.

**Roles.** Owners connect TikTok for Business and TikTok ads. Owners and editors set the target. Viewers read only.

**Demo mode.** Without `TIKTOK_BIZ_APP_ID` and `TIKTOK_BIZ_APP_SECRET`, the connect buttons save a demo connection. No call goes to TikTok. The next pull writes demo videos, account days and ads (source `demo`).

## What PostHog holds for FeedMe (read 4 Nov 2026)
- Project "Default project" (EU), events from `posthog-ios`, `posthog-android` and `web`.
- `Application Installed` (first open after install): iOS only, 99 people in September, 101 in October, 1 from 1 to 4 November.
- `feed onboarding_welcome_completed`: October 29 on iOS, 18 on Android.
- `feed checkout_handoff_started` (closest to an order): October 28, iOS only.
- Web: `funnel started`, `funnel step completed`, `funnel completed`.
- Gaps: no `Application Installed` on Android; checkout is not tracked on Android or the web under that name.

## Research for the pivot (13 Nov 2026)
**What the TikTok APIs give** (from developers.tiktok.com; points from the business-api portal could not be read and are marked unconfirmed)
- Display API, the one Vetto uses now (Login Kit; `video.list`): per video only views, likes, comments, shares, duration and create time. Every public video, 20 per page with a cursor; 600 requests per minute. `user.info.stats` adds follower, following, likes and video counts, but needs an app review (several days to two weeks: demo video, privacy and terms links) and each account signs in again.
- API for Business (business-api.tiktok.com), one developer app that covers the Marketing API (paid) and the Organic API (Business Accounts).
  - Paid: an advertiser authorises the app once; `/open_api/v1.3/report/integrated/get/` by ad and day gives spend, impressions, reach, clicks, CPM, CPC, CTR, 2 s and 6 s views, average play time, 25-100 % views, follows, profile visits, conversions. One app can serve many clients' ad accounts. Unconfirmed: scope names, review time (about 1-3 days reported), whether the advertiser token lasts until revoked or a day with a 1-year refresh.
  - Organic (TikTok Business Accounts only): per account per day profile views and followers gained and lost; per video (lifetime totals) reach, average watch time, where views came from (For You, Following, Profile, Search). Token 24 h, refresh 1 year. Unconfirmed: exact endpoints, completion rate, saves.

**What similar dashboards track** (TikTok Analytics, Ads Manager, Sprout, Metricool, Dash, Socialinsider, Motion)
- KPI tiles against the previous period (views, net followers, profile views, engagement rate; paid spend and CPM), daily trend lines, a sortable post table with top and bottom posts, where views came from, and a comparison with the account's own median.
- Engagement rate by views = (likes + comments + shares + saves) / views. Benchmarks 2026: about 3.9 % (Socialinsider, Dash Social). Hook rate (2 s views / impressions): about 30 %. Completion: no official benchmark. CPM: about 4-6 USD.
- Industry benchmarks disagree, so the account's own median is the better baseline.

## What Vetto already has on TikTok for Business (found 13 Nov 2026, `system/TIKTOK-ADS.md`)
- A Business Center, "MIH AI BV", with @feedmeplzthanks, @plsfeedmefirst and @weareextremelyhongry linked (`BC_AUTH_TT`). Ad accounts Feedme0608 and MIH AI BV.
- `engine/lib/ad-launch.js` sends paused ad plans with `ENGINE_TIKTOK_ADS_TOKEN`: the long-lived token of a TikTok for Business developer app with the Ads Management and Reporting scopes. It is one global secret, production only. Whether that developer app exists and the secret is set was not checked (it needs Cloudflare access).
- The TikTok Ads MCP login on the Mac is a different login and does not work in the engine.
- Why the accounts may not be Business accounts: a Business account can use only TikTok's Commercial Music Library, and on 4 Oct 2026 the team decided a person picks a specific song for each video (`system/CONTENT-BRAIN.md`, decision 4, still open there).

## Open questions
- Step 4b (downloads per campaign link from the API): Apple's Analytics Reports may need a key with more access than the Sales key of steps 1–3. Check this when 4b starts. Until then the weekly CSV stays.
- The local run: keys pasted on the local `/connections` page (not a terminal helper)? A fresh, empty database? Run from the session that made decisions 23–28? (Proposed 13 Nov; not answered yet.)

## Later: other clients
To count downloads, Vetto needs read access to each client's App Store Connect (a user with the Sales role, or an API key for Sales and Trends reports). It goes on the client onboarding list.
