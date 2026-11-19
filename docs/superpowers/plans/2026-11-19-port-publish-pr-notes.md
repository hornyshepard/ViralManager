# Port publish: send a finished carousel to the TikTok inbox, and result checkpoints

Source for the PR body. Plan: `docs/superpowers/plans/2026-11-19-port-publish.md`. Ports Reel Mill's posting (D141-D147)
into the engine, dev only, with posting off by default.

## What it does

- **Tokens** (T1): TikTok tokens are sealed bound to their row (`enc:v2`). When `POSTING_MODE=inbox`, the engine
  refuses to connect, refresh or send without `ENGINE_SECRET_KEY` (fail closed). The doctor grades the missing key bad.
- **TikTok photo calls** (T2): `creator_info`, the `PULL_FROM_URL` photo init (inbox endpoint only, never Direct
  Post) and the status passthrough. A demo account answers locally.
- **Dev media host** (T3): the dev Worker answers `media.vetto.world` itself (`cloudflare/src/media-host.js`). It
  serves `/pub/<public_id>/<token>/<n>.jpg` from R2 behind a per-send token whose sha256 sits in a manifest and
  which expires after 2 hours, plus the TikTok signature file. It forwards `/legal/*` to the engine, without session
  headers or cookies. Everything else gets 404.
- **Legal pages** (T4): the privacy and terms pages also answer at their `.html` URLs. They now describe photo posts and
  the private image link.
- **Rules and guards** (T5): the `publications` table and the guards. Only owners and editors may send; one live
  send per piece; at most 5 inbox sends per account in 24 hours. TikTok's declarations are kept verbatim.
- **Send** (T6): writes the manifest, runs a preflight through the public host (10 tries), then makes one init call and
  never retries it.
  - A TikTok refusal fails the row, so the piece can be sent again.
  - Any other error leaves the row `sending`, and that blocks a resend. An owner or editor can then "give up" the send.
  - A successful send records ledger `decide/send` with `channel: tiktok_inbox`.
  - No token reaches a row, a manifest, an error or the ledger.
- **Send screen** (T7): `/productions/:id/send`, laid out to TikTok's content sharing guidelines.
  - The screen holds the account, the slides, title and caption, and a privacy choice with no preset. Comments and the
    disclosure are off. It also has the AI label, "I checked the slides" and the declaration.
  - It has one button, disabled with a reason. Under it are the 24 h count and the send history, with "Check the status"
    and "Give up this send".
  - The carousel result page links to the screen only when posting is on.
- **Refresh** (T8): the 6-hour metrics run first asks TikTok about the brand's open sends from the last 7 days.
  - One failing check does not stop the others.
  - When a send is published, the run links its post to the piece through `posted.link`, which records
    `outcome/posted` and the first numbers.
  - The run deletes stale manifests.
- **Result checkpoints** (T9): `lib/checkpoints.js` and the `result_checkpoints` table.
  - At 24 h, 48 h and 7 d it keeps the first TikTok pull at or after the mark. It marks the pull late when it came
    12 h or more after the mark (24 h for the 7 d mark).
  - It compares views with the median of the same account at the same mark, over the latest 20 earlier posts. With
    fewer than 3 earlier posts the median is null.
  - It is idempotent. Each new checkpoint writes one ledger `outcome/checkpoint` (actor vetto).
  - Readers: `forProduction(productionId)` and `forBrand(brandId, {mark, since})`, for the learning jobs.
  - The run order is: refresh sends, sprints, posts, then checkpoints.
- **Failed sends** (follow-up): when a status check finds a send `FAILED`, the piece's `productions.publish_id` is
  cleared and its `publish_status`/`publish_error` are kept. The failed `publications` row stays as history, and the
  piece can be sent again (`liveFor` no longer blocks it).

## Config

- `cloudflare/wrangler.jsonc`: `git diff origin/main -- cloudflare/wrangler.jsonc` shows two hunks, both inside
  `env.dev`. They add the `media.vetto.world` custom domain route, the `PUB_FILES` R2 binding (`vetto-dev`) and the
  vars `PUBLIC_MEDIA_HOST`, `PUBLIC_MEDIA_BASE`, `PUB_PREFIX`, `TIKTOK_PREFIX_SIG_PATH`, `TIKTOK_PREFIX_SIG`,
  `POSTING_MODE: "off"` and `TIKTOK_SCOPES`. The top level and `env.staging` are unchanged. A test in
  `cloudflare/test/media-host.test.js` checks this.
- Engine env: `POSTING_MODE` (only `inbox` turns sending on) and `PUBLIC_MEDIA_BASE`. Both are listed in the doctor.
- Runbook: `system/CLOUDFLARE.md`, Dev, "Public media host". Two new rows in the public-paths table.

## Tests

- Engine, full suite (`cd engine && node --test --import ./test/setup.js 'test/*.test.js'`), final tree: **1305 tests,
  1304 pass, 1 fail**.
  - The one failure is the `batch.test.js` "Try 5 hooks" timeout. It passes alone (10/10).
  - The earlier runs on this branch hit the same kind of load timeouts: `voice`, `production-sound`, `real-background`,
    `unit-iterate` and `tiktok-dashboard-load`. Each passes when run alone. The machine's load average was about 50
    during the runs.
- New test files: `publish.test.js`, `publish-send.test.js`, `publish-routes.test.js`, `publish-refresh.test.js` and
  `checkpoints.test.js`.
- `cd cloudflare && npm test`: **16 tests, 16 pass, 0 fail**.
- `test/leftover.test.js` and `test/prompts-snapshot.test.js`: **58 pass, 0 fail**. They were run read only, with no
  snapshot update.

## Not done or not verified

- No real TikTok call was made. TikTok and the media host are stubbed `fetch` calls, or the demo account.
- No real R2 read through the Worker. The tigrisfs flush timing (the engine writes a manifest and the Worker reads it
  from R2 at once) is untested. The preflight's 10 tries are the only guard against a slow flush.
- The custom domain `media.vetto.world` is not attached. It still belongs to `reelmill-preview`. See the manual steps
  in the runbook.
- It is not verified that the Display API returns numbers for photo posts. Checkpoints for a carousel depend on it.
- Not deployed. No wrangler command was run.
