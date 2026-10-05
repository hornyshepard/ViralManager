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
| The path of "Apply an authorization code" is `/tt_video/authorize/` | **Not found.** No TikTok page we could read names that path. The plan uses it and marks it to check | - |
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

## 8. Still unknown

- The path of "Apply an authorization code" (`/tt_video/authorize/` or a newer one), and whether FeedMe's own account goes through `TT_USER` or `BC_AUTH_TT` instead of post codes.
- Whether `operation_status: DISABLE` is accepted on each create, and the exact status update paths.
- Whether the Display API `id` is the `tiktok_item_id`.
- Where a unit's piece keeps its post id: today a production keeps only its draft's `publish_id`. A sprint variant keeps `tiktok_video_id`.
- The optimisation goal and event for "sign-ups" in an app campaign; the app id and the Netherlands location id.
- The scope names on the app form, per-endpoint rate limits, and the minimum daily budget in euros.

The plan marks each of these as "to check" next to the field it concerns.
