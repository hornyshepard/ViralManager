# TikTok posting: scheduled, several accounts, direct

Decision entry (7 Dec 2026, Toyesh's brief; to be confirmed by Dumitru and Alina). The code is `engine/lib/publish.js`, `engine/routes/publish.js`, `engine/lib/scheduler.js` (the due-post job) and `cloudflare/src/due.js` (the wake). Staging first; nothing is deployed from this change.

## What was decided

1. **Direct post.** `POSTING_MODE` is `off`, `inbox` (a draft the person posts in TikTok) or `direct` (the app posts). `TIKTOK_AUDITED` (default off): until TikTok has audited the app, every direct post is forced to `SELF_ONLY`, and the screen says "private until TikTok's audit". `video.publish` is requested only in direct mode. The screen follows TikTok's content-sharing guidelines: `creator_info` before a send, the privacy list from the creator's options with no default, comments/duet/stitch respecting the creator's settings, the commercial disclosure, the declaration, the maximum video length.
2. **Schedule.** A post goes now or at a time in the brand's time zone. Every choice is stored when it is scheduled. When it is sent, `creator_info` and the guards are checked again and the public media token is made then (2 hours), never at schedule time. States: `scheduled`, `sending`, `processing`, then `published`, `in_inbox` or `failed`; `scheduled` can become `cancelled`. A person can cancel and change the time while it is `scheduled`.
3. **Claim and no retry.** The due-post job takes a row with one `UPDATE ... WHERE status = 'scheduled' AND claim_token IS NULL`: two runs, or a run and a person, send it once. Nothing is retried by itself. A TikTok refusal is `failed` (a person may retry). A network error or a 5xx after the call started is `failed` and `uncertain` (the post may have gone): a retry needs the person to confirm that they looked in TikTok. A row stuck in `sending` for 45 minutes becomes `failed` and `uncertain`; a scheduled row 30 minutes late or more becomes `failed` and can be retried.
4. **Several accounts.** One screen, several accounts: one row per account, sharing a group id. One live post per (brand, production, account). "Retry the group" resends only the failed rows. The per-account 24 h caps stay: 5 inbox sends, and for direct posts a constant (`DIRECT_PER_24H` = 15) that is an estimate: TikTok's number is not in this repository, check it in TikTok's documentation.
5. **A `platform` column** (default `tiktok`) is on every row. Instagram is not built.
6. **Video** goes through the same queue: an inbox draft or a direct post, by file upload (no public media host needed). The old "Send to TikTok drafts" button now makes a row.
7. **Wake.** The Worker's 5-minute cron wakes the container only when `files/data/next-due.json` says a post is due (`system/CLOUDFLARE.md`).

## Not verified here

- No real TikTok call was made. The direct `post_info` field names, `is_aigc` for a photo post, and the direct cap are from TikTok's documentation as remembered and need one real send on the sandbox account.
- The screen was not opened in a browser; only its HTML is tested.
- Staging has no public media host, so a carousel cannot be sent from staging until `PUBLIC_MEDIA_BASE` points at one (the host is dev only). A video works by file upload.
- The video preview on the screen is not built.

## To do by hand

1. In the TikTok developer portal add the `video.publish` scope, and submit the app for audit. Until it passes, leave `TIKTOK_AUDITED` unset.
2. Set `POSTING_MODE` (`inbox` or `direct`) in the environment's vars; reconnect each TikTok account so its login has `video.publish`.
3. After the deploy, check that the Worker shows both crons and the `ENGINE_FILES` binding, on staging too.
