# Instagram posting

Vetto posts to Instagram through the **Instagram API with Instagram Login** (`graph.instagram.com`). No Facebook Page is needed; the Instagram account must be a **Business or Creator** account. The code is `engine/lib/instagram.js` (client, tokens, publish), `engine/routes/instagram.js` (connect, disconnect, the card on the Connect page). The scheduler does not call it yet: the queue calls `sendInstagram` when it is ready.

## What the code does

- Connect: `/auth/instagram/start` sends the owner to Instagram with scopes `instagram_business_basic` and `instagram_business_content_publish` and a signed, single-use state (15 minutes). `/auth/instagram/callback` swaps the code for a short token, then a long one (60 days), reads the account (id, username, account type), stores it, and links it to a Vetto account (platform Instagram, the `@handle`; one is made when none has that handle).
- Storage: table `instagram_accounts`, per brand. The token is sealed like the TikTok ones (`enc:v2`, bound to the brand and the Instagram user, `ENGINE_SECRET_KEY`). Disconnect deletes the token and keeps the row.
- Renewal: a long token is renewed in its last 7 days (Instagram allows it once the token is 24 hours old). It happens before every send (`liveToken`); `refreshDue()` renews every due token of every brand for a job. A token that ran out cannot be renewed: connect the account again.
- Send: `sendInstagram({ accountId, kind, mediaUrls, caption })`. `kind` is `reel` (one `.mp4`), `image` (one) or `carousel` (2 to 10 images or `.mp4` videos). `accountId` is the `instagram_accounts` id of the current brand (`forSocialAccount(socialId)` finds it from a Vetto account). It reads the 24-hour posting limit (100), makes the container, polls its `status_code` until `FINISHED` (5 seconds apart, up to 36 times; `ERROR` or `EXPIRED` fails), then calls `media_publish`. It returns `{ externalId, permalink }` or throws `InstagramError`.
- `error.uncertain` is true only when `media_publish` was called and its outcome is unknown (no answer, a 5xx, or a 200 with no id). The caller must look at the account before it sends again. `error.reconnect` says the person must connect the account again; `error.transient` says a later try may work.
- The media is pulled by Instagram from a public URL: the media host (`system/CLOUDFLARE.md`, "Public media host"). Video needs H.264 and AAC in an MP4.

## Meta setup (once, by hand)

1. Go to developers.facebook.com, My Apps, Create app. Use case: "Other", type "Business".
2. Add the product **Instagram**, then "API setup with Instagram login". Copy the **Instagram app ID** and **Instagram app secret** (not the Meta app's own ID and secret).
3. In "Set up Instagram business login", Business login settings, add the redirect URL: `https://staging.vetto.world/auth/instagram/callback` (and `https://vetto.world/auth/instagram/callback` for production, later). It must match exactly.
4. Permissions: `instagram_business_basic` and `instagram_business_content_publish`. In development mode they work for people who have a role on the app; add the test Instagram accounts under App roles, Roles, Instagram Testers, and accept the invitation in the Instagram app (Settings, Website permissions, Apps and websites, Tester invites). Posting for other people's accounts needs App Review and Business Verification.
5. Set the secrets (each command asks for the value):
   ```sh
   cd cloudflare
   npx wrangler secret put INSTAGRAM_APP_ID --env staging
   npx wrangler secret put INSTAGRAM_APP_SECRET --env staging
   ```
   `ENGINE_SECRET_KEY` must be set on that environment too (it is on staging and production).
6. Deploy staging (merge into `main`; the secrets are picked up on the next page load).
7. On the Connect page, Instagram card, press "Connect Instagram" with an owner account and sign in with a tester account.
8. First test: send one image to the test account from a script or the queue once it exists. Check `Access` does not cover `media-staging.vetto.world` first (`system/CLOUDFLARE.md`).

## Limits and notes

- 100 posts a day through the API per account (carousels count once). A reel must be 3 to 90 seconds, a carousel 2 to 10 items.
- Nothing here was run against Meta: the endpoints and fields follow Meta's documentation of Nov 2026, and every call is stubbed in `engine/test/instagram.test.js`. The first real sign-in and post will show if a field name moved.
- Meta never calls the app, so no Access bypass is needed for Instagram.
