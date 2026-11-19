# TikTok Ads: what the docs say (phase C)

Checked on 5 Oct 2026 for [INTEGRATION-PLAN.md](INTEGRATION-PLAN.md) phase C, section 4 "Verify before building" and open decision 2 (Spark Ads first). No TikTok API was called.

How it was checked: the API reference on business-api.tiktok.com renders in the browser only, so a plain fetch returns its title and nothing else. The facts below come from the docs' indexed text (web search on business-api.tiktok.com) and from the ads.tiktok.com help pages, which load in full. "Verified" means a TikTok page states it; "not found" means no TikTok page we could read states it. Read each "verified (index)" row once more in a browser before the first real call.

The code is [engine/lib/tiktok-ads.js](../engine/lib/tiktok-ads.js). It builds the requests as a dry-run plan and sends nothing. The unit page shows the plan under Ads → "Ad plan (dry run)".

## 1. The developer app

| Fact | Status | Source |
|---|---|---|
| Register as a developer with a company email (a personal or temporary address is rejected); pick the user type (direct advertiser, agency, technology company). The result comes within three business days | Verified (index) | [Register as a developer](https://business-api.tiktok.com/portal/docs/register-as-a-developer/v1.3) |
| Create a developer app: name, description, redirect URL, the "scope of permission". The scopes decide which endpoints the app may call and must match the description. Review takes 2 to 3 business days | Verified (index) | [Create a developer app](https://business-api.tiktok.com/portal/docs/create-a-developer-app/v1.3) |
| Features behind an allowlist are asked for under Allowlist Management; the answer comes by email | Verified (index) | [Get started](https://business-api.tiktok.com/portal/docs/get-started-guide/v1.3) |
| The exact scope names FeedMe needs (ad account, ads management, reporting, TikTok accounts or Spark Ads) | Not found: read them on the app form | - |

## 2. OAuth for an advertiser account

| Fact | Status | Source |
|---|---|---|
| The app's page shows an "Advertiser authorization URL". The advertiser opens it and approves; TikTok redirects to the app's redirect URL with `auth_code` and `state` | Verified (index) | [Generate an access token](https://ads.tiktok.com/gateway/docs/index?identify_key=c0138ffadd90a955c1f0670a56fe348d1d40680b3c89461e09f78ed26785164b&language=ENGLISH&doc_id=1738373164380162) |
| `POST https://business-api.tiktok.com/open_api/v1.3/oauth2/access_token/` with `app_id`, `secret`, `auth_code` (JSON). The `auth_code` lives one hour and works once | Verified (index) | same page |
| The answer holds `access_token` and `advertiser_ids`. The token does not expire; it stops working when the advertiser cancels the authorization. Every later call sends it in the `Access-Token` header | Verified (index) | same page; [Get authorized ad accounts](https://business-api.tiktok.com/portal/docs/get-authorized-ad-accounts/v1.3) |
| `GET /oauth2/advertiser/get/` with `app_id` and `secret` lists the ad accounts the token reaches | Verified (index) | [Get authorized ad accounts](https://business-api.tiktok.com/portal/docs/get-authorized-ad-accounts/v1.3) |
| The organic login (`/tt_user/oauth2/token/`, 24 h token, one-year refresh) is a different flow, for TikTok accounts, not for ad accounts | Verified (index) | [Accounts API authentication](https://business-api.tiktok.com/portal/docs/accounts-api-authentication/v1.3) |

## 3. Spark Ads

| Fact | Status | Source |
|---|---|---|
| A creator makes a post code in the TikTok app: the post → ⋯ → Ad settings → Generate. Ads Manager takes up to 20 codes at a time | Verified | [Spark Ads creation guide](https://ads.tiktok.com/help/article/spark-ads-creation-guide) |
| A code can be deleted only when no ad uses it; one Ads Manager account holds at most 10,000 Spark Ads; one TikTok account's posts run in at most 2,000 ads | Verified | same; [Identity](https://ads.tiktok.com/help/article/identity) |
| The API has "Apply an authorization code", "Get info about a Spark Ad post", "Get Spark Ad posts" and "Unbind a Spark Ad post" | Verified (index): the names only | [Identities](https://business-api.tiktok.com/portal/docs/identities/v1.3) |
| The path of "Apply an authorization code" is `/tt_video/authorize/` | Verified on 1 Nov 2026 (section 8) | TikTok Ads MCP |
| `identity_type` takes `CUSTOMIZED_USER`, `AUTH_CODE`, `TT_USER`, `BC_AUTH_TT`. Spark Ads use the last three: `AUTH_CODE` (a post authorised with a code), `TT_USER` (the linked TikTok business account), `BC_AUTH_TT` (an account authorised in the Business Center) | Verified (index) | [Get the identity list](https://business-api.tiktok.com/portal/docs/get-the-identity-list/v1.3); [Create Carousel Ads](https://business-api.tiktok.com/portal/docs/create-carousel-ads/v1.3) |
| `BC_AUTH_TT` needs `identity_authorized_bc_id`, the Business Center's id | Verified (index) | [Get the identity list](https://business-api.tiktok.com/portal/docs/get-the-identity-list/v1.3) |
| TikTok is phasing out the custom identity (`CUSTOMIZED_USER`), the identity of non-Spark ads | Verified | [Identity](https://ads.tiktok.com/help/article/identity) |
| `POST /ad/create/` still takes `tiktok_item_id` for a Spark Ad ("Spark Ads Pull"): the post is named by `tiktok_item_id`, and `video_id`, `image_ids`, `ad_text` are left out. Since v1.3 it is a string | Verified (index) | [Create manual ads](https://business-api.tiktok.com/portal/docs/create-ads/v1.3); [Get ads](https://business-api.tiktok.com/portal/docs?id=1735735588640770) |
| With `ad_format = SINGLE_VIDEO` and `identity_type` `TT_USER` or `BC_AUTH_TT`, pass `video_id` or `tiktok_item_id` | Verified (index) | [Get the identity list](https://business-api.tiktok.com/portal/docs/get-the-identity-list/v1.3) |
| The ad body sits in a `creatives` list in v1.3 | Not found: assumed from v1.3 examples, marked to check | - |

## 4. Campaigns, ad groups, status

| Fact | Status | Source |
|---|---|---|
| `POST /campaign/create/` with `advertiser_id`, `campaign_name`, `objective_type` (for example `APP_PROMOTION` with `app_promotion_type: APP_INSTALL`, `TRAFFIC`), `budget_mode`, `budget` | Verified (index): an example request | [Campaign Management](https://business-api.tiktok.com/portal/docs?id=1735713781404673) |
| `POST /adgroup/create/` takes `budget_mode` (`BUDGET_MODE_DAY` for a daily budget), `budget`, `budget_optimize_on` | Verified (index) | [Create an ad group](https://business-api.tiktok.com/portal/docs/create-an-ad-group/v1.3) |
| An ad group's daily budget must be above 20 USD | Verified (index) | [Create an ad group](https://business-api.tiktok.com/portal/docs/create-an-ad-group/v1.3); [About budget](https://ads.tiktok.com/help/article/budget?lang=en) |
| The budget mode cannot change once the campaign or ad group is live | Verified (index) | same |
| `operation_status` is `ENABLE` or `DISABLE`; "Update the operation statuses of campaigns", "Update the statuses of ad groups" and "Update the statuses of ads" exist | Verified (index): the values and the names | [Campaign Management](https://business-api.tiktok.com/portal/docs?id=1735713781404673) |
| `operation_status: DISABLE` is accepted on create, so nothing runs before a read-back | **Not found** in the text we could read. The plan sends it on all three creates and keeps the campaign paused as the master switch | - |
| The update paths are `/campaign/status/update/`, `/adgroup/status/update/`, `/ad/status/update/`, with `DELETE` as a third value | Not found: only the names above. Marked to check | - |
| A create call takes an idempotency key | **Not found.** The `request_id` in answers is TikTok's log id. The plan's key goes into the campaign name, and the read step looks for that name before any create | [Campaign Management](https://business-api.tiktok.com/portal/docs?id=1735713781404673) |

## 5. Reports

| Fact | Status | Source |
|---|---|---|
| `GET /report/integrated/get/` with `advertiser_id`, `report_type: BASIC`, `service_type: AUCTION`, `data_level` (`AUCTION_AD` for ads; it must match the dimensions), `dimensions`, `metrics`, a date range | Verified (index) | [Basic reports](https://business-api.tiktok.com/portal/docs/basic-reports/v1.3) |
| Metric names: `spend`, `impressions`, `clicks`, `ctr`, `conversion`, `cost_per_conversion` | Verified (index) for `cost_per_conversion`; the others are the standard names in the same list | [Basic report supported metrics](https://business-api.tiktok.com/portal/docs?rid=wtljluwz8r&id=1751443967255553) |
| `video_play_actions`: plays started, replays excluded | Verified (index) | same |
| `video_watched_2s`: plays of at least 2 s per impression, replays excluded | Verified (index); the help page has the same definition | same; [Video play metrics](https://ads.tiktok.com/help/article/video-play?lang=en) |
| `video_watched_6s`: plays of at least 6 s. `engaged_view` is the "6-second focused view": 6 s, or the whole video when shorter, or one engagement in the first 6 s | Verified (index) | same |
| The API does not offer every metric Ads Manager shows | Verified (index) | same |

How the engine stores a report row (`metric_snapshots`, `source = 'tiktok_ads'`): `impressions` ← `impressions`; `views` ← `video_play_actions`; `views_2s` ← `video_watched_2s`; `clicks` ← `clicks`; `results` ← `conversion`; `spend` ← `spend`; `likes`, `comments`, `shares` ← the same names. CTR and cost per conversion are worked out from those, as `lib/evaluate.js` does (hook rate = `views_2s` / `impressions`). `video_watched_6s` has no column yet.

## 6. Rate limits

| Fact | Status | Source |
|---|---|---|
| Each app has a level: Basic 10 QPS (the default), Advanced 20, Premium 30, Ultimate 50. Limits are counted per second, per minute and per day | Verified (index) | [Rate limits](https://business-api.tiktok.com/portal/docs/rate-limits/v1.3) |
| Per-endpoint limits and the error code when one is hit | Not found | - |

## 7. Post ids

| Fact | Status | Source |
|---|---|---|
| The Display API video `id` equals the Spark Ads `tiktok_item_id` | **Not found.** TikTok's video object calls its `id` the item id, which points that way, but no page says the two are the same. Check it with one posted video before the first real ad | [Video object](https://developers.tiktok.com/doc/tiktok-api-v2-video-object) (search result) |
| A Spark Ad pulled from a post has `video_id` null in "Get ads" | Verified (index) | [Get ads](https://business-api.tiktok.com/portal/docs?id=1735735588640770) |

## 8. Checked with the TikTok Ads MCP, 1 Nov 2026

The official TikTok for Business MCP (`tiktok-ads`) gives each endpoint's schema, and a read-only inventory of FeedMe's accounts was taken with it (the board note `.claude/board/TIKTOK-ADS-INVENTAR-2026-11-01.md`, on the Mac, not in git). Nothing was created or paid. What it settled:

| Fact | Source |
|---|---|
| TikTok stops the manual app-campaign flow on 1 Jan 2027. The plan now builds Upgraded Smart+ requests: `/smart_plus/campaign/create/`, `/smart_plus/adgroup/create/`, `/smart_plus/ad/create/`, with `/smart_plus/…/get/` and `/smart_plus/…/status/update/` | MCP tool schemas |
| Smart+ objectives are `APP_PROMOTION`, `WEB_CONVERSIONS` and `LEAD_GENERATION`. There is no `TRAFFIC`: clicks to a link are `WEB_CONVERSIONS` with `sales_destination: WEBSITE`, ad group `promotion_type: WEBSITE`, `optimization_goal: CLICK`, `billing_event: CPC` (as the MIH AI BV campaign of 28 Oct ran) | schemas; inventory |
| Campaign and ad group creates take a `request_id` (a 64-bit integer as a string): a retry with the same id runs once. The plan derives it from its key | schemas |
| `operation_status: DISABLE` is accepted on every create; the status updates take `ENABLE`, `DISABLE` and `DELETE` (`campaign_ids`, `adgroup_ids`, `smart_plus_ad_ids`, 1-20 each) | schemas |
| With CBO off (`budget_optimize_on: false`) the campaign keeps `BUDGET_MODE_INFINITE` and each ad group has `BUDGET_MODE_DYNAMIC_DAILY_BUDGET` or `BUDGET_MODE_TOTAL`. Schedule times are UTC | schemas |
| A Spark Ad with a `TT_USER`, `BC_AUTH_TT` or `AUTH_CODE` identity on TikTok, for `APP_PROMOTION` or `WEB_CONVERSIONS`, needs `ad_configuration.call_to_action_id`: a CTA portfolio from `/creative/portfolio/create/` (type `CTA`), not a `call_to_action` value | schemas |
| "Apply an authorization code" is `POST /tt_video/authorize/` (`auth_code`; a `+` is sent as `%2B`) | schemas |
| FeedMe's accounts are linked through the Business Center "MIH AI BV" (`BC_AUTH_TT`): @feedmeplzthanks, @plsfeedmefirst, @weareextremelyhongry. Frank May (Real) is not linked. No post code was ever used | inventory |
| The Netherlands is location id `2750405`. The FeedMe iOS app is app id `7690876184833474612`; only in MIH AI BV does it have a measurement partner (TikTok Business SDK) | inventory |
| Ad groups ran at 20 EUR a day in Oct 2026, so the plan allows 20 and above | inventory |
| Every Spark Ad found carries the post id in its `tiktok_item_id`, the same number as in the post's link | inventory |

## 9. Still unknown

- Which ad account the plan uses: Feedme0608 (the history) or MIH AI BV (the app with the TikTok SDK). The plan leaves it as a slot until someone picks one of the brand kit's ad accounts (`ads.advertisers`) on the plan page.
- Whether the TikTok Business SDK is really in the FeedMe app, and which events it sends (install, sign-up).
- TikTok's table of minimum daily budgets per currency.
- The scope names on the developer app form and per-endpoint rate limits (the MCP allows 6 calls a second per tool).

The plan marks each of these as "to check" next to the field it concerns.

## 10. Sending from Vetto (the Launch buttons)

`engine/lib/ad-launch.js` sends the plan of a unit's ad set from its Ad plan page (`/units/:id/ad-plan`). Three clicks, each its own step:

| Step | Who | What it calls | Spends |
|---|---|---|---|
| Create it in TikTok, paused | the admin, logged in with their own password | the find step; `/creative/cta/recommend/` and `/creative/portfolio/create/` once per ad account and set of buttons; the Smart+ campaign, ad groups and ads with `operation_status: DISABLE`; then the three `/smart_plus/…/get/` to read back | nothing |
| Turn it on | the admin, own password, after ticking "I approve spending up to …" (the ceiling) | ads, then ad groups, then the campaign: `ENABLE` | from here |
| Pause it | anyone logged in | the campaign: `DISABLE` | stops |

- The ad account is chosen on the page (Feedme0608 or MIH AI BV), with the daily budget per ad group (at least 20) and the days.
- A piece's post id is the one its pasted TikTok link gave, else a TikTok post marked by hand, else the number in the post's link.
- If any create or the read-back fails, the half-made campaign is deleted (it never ran) and the error stays on the page. The same plan cannot be sent twice; the find step also stops a plan that TikTok already has.
- What was sent is kept in the table `ad_launches` (space Stage): the ids TikTok gave, the ceiling, who created, turned on and paused it, and each step.
- Not sent from Vetto yet: post codes (`AUTH_CODE`), and the report pull (the numbers still come in by import on the Paid ads page).

**The token.** The buttons show only when the server has `ENGINE_TIKTOK_ADS_TOKEN`: the long-lived access token of a TikTok for Business developer app (business-api.tiktok.com → My Apps), approved for the Ads Management and Reporting scopes and authorized by the ad account's owner. It is a Cloudflare secret on production only (`npx wrangler secret put ENGINE_TIKTOK_ADS_TOKEN`); staging never has it, so staging never spends. The TikTok Ads MCP login used on the Mac is a different login and does not work here.
