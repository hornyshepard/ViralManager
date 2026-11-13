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
