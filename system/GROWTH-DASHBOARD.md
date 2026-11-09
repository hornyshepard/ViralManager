# Growth dashboard: App Store and TikTok

The dashboard that shows whether Vetto's TikTok content brings FeedMe installs, and which pieces do.
Owner: Toyesh. Status: plan updated for main's measuring loop (9 Nov 2026); the build starts at Task 1. Each decision is dated; the newest is last.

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

## What PostHog holds for FeedMe (read 4 Nov 2026)
- Project "Default project" (EU), events from `posthog-ios`, `posthog-android` and `web`.
- `Application Installed` (first open after install): iOS only, 99 people in September, 101 in October, 1 from 1 to 4 November.
- `feed onboarding_welcome_completed`: October 29 on iOS, 18 on Android.
- `feed checkout_handoff_started` (closest to an order): October 28, iOS only.
- Web: `funnel started`, `funnel step completed`, `funnel completed`.
- Gaps: no `Application Installed` on Android; checkout is not tracked on Android or the web under that name.

## Open questions
- Step 4b (downloads per campaign link from the API): Apple's Analytics Reports may need a key with more access than the Sales key of steps 1–3. Check this when 4b starts. Until then the weekly CSV stays.
- Who on the FeedMe side can make an App Store Connect API key (Admin or Account Holder of the FeedMe team)?

## Later: other clients
To count downloads, Vetto needs read access to each client's App Store Connect (a user with the Sales role, or an API key for Sales and Trends reports). It goes on the client onboarding list.
