# Port Publish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended), or execute it inline in this session, to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A finished carousel goes to the brand's TikTok inbox as a photo post. TikTok pulls the slides by `PULL_FROM_URL` from `media.vetto.world/pub/…`, which the dev Worker serves from R2 behind a per-send token. The send screen follows TikTok's content sharing guidelines. The guards are: approvers only, one live publication per post, and at most 5 inbox sends per account in 24 hours. Everything is switched by `POSTING_MODE`, which is `off` by default. TikTok tokens get Reel Mill's row binding, and the copy fails closed when posting is on. Posted items get 24 h, 48 h and 7 d result checkpoints against the account's rolling median. Vetto's 6-hour metrics pull stays as it is.

**Architecture:**
- **Engine.**
  - New `lib/publish.js` holds the rules, the `publications` table, the guards, the send, the status refresh and the give-up.
  - `lib/tiktok.js` gains the photo calls `creatorInfo`, `photoInitBody` and `initPhotoPost`, and demo-mode copies of them.
  - Carousel finals are already 1080-wide JPEGs in `UPLOAD_DIR` (`lib/carousel.js` `startRender`), so nothing is converted.
  - For each send the engine writes a manifest, `UPLOAD_DIR/pub/<public_id>.json`. It holds the token's SHA-256, the expiry and the slide file names. `UPLOAD_DIR` is the tigrisfs mount of `files/data/uploads/` in the bucket (`cloudflare/container/start.sh`).
  - Before the init call, the engine fetches its own public URL to check the chain: domain, Worker, R2 and guard.
- **Worker.**
  - New `cloudflare/src/media-host.js`. On the media host it answers only:
    - the TikTok signature file;
    - `/pub/<public_id>/<token>/<n>.jpg`, read straight from an R2 binding, so the container never wakes for a TikTok pull;
    - `/legal/*`, forwarded to the engine.
  - Everything else on that host is a 404.
  - The R2 binding, the route and the vars exist only in `env.dev`, so staging and production are unchanged.
- **Checkpoints.** New `lib/checkpoints.js` runs after the existing 6-hourly `posted.pullAll()`. For each linked production it records the first snapshot past each mark (24 h, 48 h, 7 d) with its real age, the median of the same account's last 20 checkpoints at that mark, and the ratio between the two.

**Tech Stack:** Node 24 ESM, Express 5, `node:sqlite`, `node:test`, `node:crypto` on the engine. Plain Workers JS with Web Crypto and an R2 binding for the Worker, tested with `node --test` in `cloudflare/`. No new dependency.

**Spec:**
- `/Users/toyesh.chakravorty/Documents/Coding/reelmill/docs/handoff/vetto-goal-brief.md`: section 4 (TikTok, Dev deployment > Public media host), section 5 rows "Publishing" and "Connect and stats", and section 6 item 5. The goal brief wins over the other briefs.
- The Reel Mill reference is read only. Its working tree has uncommitted edits; the lines cited below as "(wt)" are in those edits, not in a commit.
  - `worker/publish.ts`:
    - :8-12 constants
    - :15-26 declaration and disclosure
    - :39-60 `checkChoices`
    - :91-98 `recentSends`
    - :104-140 `publishScreen`
    - :146-236 `sendPost`
    - :243-292 status, give-up and refresh
    - :295-298 `blockedOnMediaHost` (wt)
    - :302-304 signature (wt)
    - :306-324 `servePublicMedia`
  - `worker/lib/tiktok.ts:171-237` (creator_info, photo init body, status)
  - `migrations/0005_publish.sql:2-33`
  - `worker/index.ts:14-15` (wt)
  - `worker/lib/crypto.ts:10-28`
  - `worker/returnpipe.ts:66,79-86` (token AAD, refresh rotation)
  - `wrangler.jsonc` (wt): the custom domain `media.vetto.world` on `reelmill-preview`
  - `docs/DECISIONS.md:150-157` (D141-D148)
  - `public/legal/privacy.html` (wt)
  - `test/publish.test.ts` (test ideas)

## Findings that shape this plan

**Token encryption: vetto is weaker on two points only, so only those two are ported (item 3).**

| | Vetto (`lib/secrets.js`, `lib/tiktok.js`) | Reel Mill (`worker/lib/crypto.ts`, `worker/returnpipe.ts`) |
|---|---|---|
| Cipher | AES-256-GCM, random 96-bit IV, versioned `enc:v1:` | AES-GCM 256, random 96-bit IV, `v1.` |
| Additional data | the field name only (`tiktok.access_token`) | the field **and the account** (`access:<accountId>`) |
| No key | stores tokens **in clear**, with a warning | refuses (`SetupError`) |
| Refresh rotation | yes, the rotated refresh token is sealed and stored (`accessToken()`), with a 60 s margin | yes, with a 5 min margin |
| Extras | re-seals at start, doctor line, key validation | none |

Vetto is weaker on two counts:
- **(a) Row binding.** With the field-only additional data, a sealed token copied into another account's row, or another brand's row, still opens. This matters now that vetto is multi-brand.
- **(b) Clear fallback.** A copy without a key stores tokens in clear.

Task 1 ports (a) as `enc:v2:`. The additional data becomes `<field>:<brand_id>:<open_id>`; `open_id` is known before the row exists. `v1` is still read and is re-sealed to `v2` at start.

Task 1 ports (b) only when posting is on (`POSTING_MODE` is not `off`). Production and staging never set it, so FeedMe production's behaviour does not change (see PO decision 9). Rotation and everything else stay as they are.

**Metrics (item 4).**
- Vetto pulls numbers every 6 hours into `metric_snapshots` (`lib/scheduler.js` `pullAllMetrics`, `lib/posted.js` `pullAll`). Each pull is one row, with no anchor to the post time and no median.
- The dashboard pull keeps `tiktok_videos.created_at` (TikTok's `create_time`) and `tiktok_account_days.followers` (daily followers, only with `user.info.stats`).
- Missing:
  - the 24 h, 48 h and 7 d checkpoints;
  - the account's rolling median;
  - on dev, the `user.info.stats` scope that the daily follower change needs.
- Task 9 adds the first two. Task 3 sets `TIKTOK_SCOPES` (with stats) in `env.dev`.

**The ledger (#214, `claude/learning-ledger`) already records:**
- the inbox send in `ailabel.sendProduction`;
- the posted link in `posted.link`, with `caption_changed`.

This plan does not touch those captures. The new photo path is a new call site, so Task 6 records its send with the **same** event shape and dedupe key form (`productions:<id>:send:<publish_id>`). Posted links on photo posts go through `posted.link` and are captured there. **This plan starts after #214 merges** (see Sequencing).

## Global Constraints

- **Dependencies and abstractions.** None new. `lib/publish.js` and `lib/checkpoints.js` follow the existing module style:
  - `db.exec(CREATE TABLE IF NOT EXISTS …)` at import
  - `B()` on every query
  - plain functions
- **Brand scope.**
  - Both new tables carry `brand_id NOT NULL REFERENCES brands(id)`.
  - Both are added to `BRAND_TABLES` in `lib/brand.js`, and every query names `brand_id = ?` with `B()`.
  - `test/brand-scope.test.js` and `test/brand-isolation.test.js` stay green.
- **Nothing brand-specific in code.**
  - Handles, account names and the operator name come from rows or `brandCtx()`.
  - `test/leftover.test.js` stays green: no new FeedMe, €, Amsterdam or person names.
  - The prompt snapshots are untouched (this plan touches no prompt). Never run `UPDATE_SNAPSHOTS=1`.
- **Round 16 kit.** The send screen uses the existing page shell and classes: `page()`, `card`, `stack`, `form-actions`, `button.primary` once per page, `check`, `small`, `warn-text`. It adds no new CSS colour. `test/design-system.test.js` stays green.
- **TikTok safety.**
  - Never post except inbox drafts (`post_mode: MEDIA_UPLOAD`). `direct` is refused in code: `postingMode()` maps any value other than `inbox` to `off`.
  - An init call is never retried automatically.
  - Tests never reach TikTok: they use demo mode or a stubbed `fetch`.
- **Secrets.**
  - Token values never go into rows (other than sealed), logs, errors, ledger payloads or manifests.
  - The media token is stored only as its SHA-256.
  - Never print, log or commit secret values.
- **No production change.**
  - The top level and `env.staging` of `cloudflare/wrangler.jsonc` stay byte-identical.
  - Every Worker behaviour added here is inert without the `PUB_FILES` binding and `PUBLIC_MEDIA_HOST`, which only `env.dev` has.
- **Git.** Commit messages have no attribution lines. Never push. Toyesh approves merges.
- **Commands** (from the worktree root):
  - one engine file: `cd engine && node --test --import ./test/setup.js test/<file>.test.js`
  - full engine suite: `cd engine && node --test --import ./test/setup.js 'test/*.test.js'`
  - Worker: `cd cloudflare && node --test 'test/*.test.js'`
  - leftover: `cd engine && node --test --import ./test/setup.js test/leftover.test.js`
  - snapshots (read only): `cd engine && node --test --import ./test/setup.js test/prompts-snapshot.test.js`
  - Timing tests can flake under load. Re-run a failing file alone before treating it as real.

## Sequencing against other work

- **Start after `claude/learning-ledger` (#214) merges to main.** Rebase this branch on it first.
  - Task 6 calls `ledger.record` and Task 8 relies on `posted.link`'s capture. Both exist only on that branch.
  - If #214 is not merged when execution starts, run Tasks 1-5 and 9, and hold 6, 7 and 8. Task 9's ledger line is guarded the same way (see Task 9).
- **The checkpoints (Task 9) are owned here.** The learning-jobs plan (nightly job, predictions at 48 h and 7 d) should read them through `checkpoints.forProduction(id)` and `checkpoints.forBrand({mark, since})`, not build its own. The controller should confirm this split.
- **The carousel port** may add a "Check before posting" state on carousels. Task 7 reads it through `carousel.needsCheck?.(p)` when present (PO decision 7). The send needs no other change from that port.

## Review Focus

1. **The media host is not a way into the app.**
   - On `media.vetto.world`, every path other than the signature file, `/pub/<id>/<64 hex>/<n>.jpg` and `/legal/*` is a 404 from the Worker, before any engine call.
   - `/legal/*` reaches the engine with no session, and the engine's `OPEN` list already admits it.
   - Task 3 tests `/`, `/b/x/`, `/api/radar`, `/pub/../x` and `/legal/privacy.html`.
2. **The token guard.** Each of these is a plain 404 with no body detail:
   - a wrong token;
   - an expired manifest;
   - `n >= files.length`;
   - a manifest file name with a slash;
   - a missing object.
   - The token is compared by SHA-256 hex, and never stored or logged in clear. Task 3 and Task 6 test this.
3. **A send whose outcome is unknown.** A network error or timeout after the init call leaves the row `sending`, which blocks a resend until an approver gives up on it. A `TikTokError` (TikTok said no) marks the row `failed`, so the post can be sent again. Task 6 tests both.
4. **Posting off by default.** With `POSTING_MODE` unset, `off` or `direct`:
   - the screen shows "Posting is off" and no send button;
   - the POST answers 503 naming `POSTING_MODE`;
   - the token fail-closed rule does not apply.
   - Tasks 5 and 7 test this.
5. **Old `enc:v1:` tokens.**
   - They still open, are re-sealed to `v2` at start, and a `v2` token moved to another brand's row fails to open.
   - The existing `tiktok-accounts`, `contracts` and `tiktok-page` tests stay green with no key set (posting off).
   - Task 1 tests this.

## Decisions taken in this plan (justified; no PO input needed)

- **`direct` is not offered.** The brief's L3 (direct posting) is out of scope for the 6 weeks, so `postingMode()` returns `inbox` or `off` only. The publication row still has a `mode` column for later.
- **The rate count spans every inbox send of the account**, video and photo alike. TikTok's cap of 5 pending shares in 24 hours is per account.
  - Counted: `productions.publish_at` and `variants.publish_at` within the last 24 hours for that `tiktok_account_id`, plus `publications` rows still `sending` (outcome unknown) in that window.
  - `recordSend` already sets `publish_at` on every successful send.
  - Reel Mill's extra cap of 3 sends a day (D145, "a guess") is not ported, because the brief names only the 5/24h guard (PO decision 4).
- **One live publication per post.**
  - The partial unique index is `publications(brand_id, production_id) WHERE status != 'failed'`, as in Reel Mill `0005_publish.sql:33`.
  - There is also a check that `productions.publish_id` is null, so a carousel whose video version was already sent as a draft is refused too.
  - On success the send calls `accounts.recordSend('productions', …)`, so the existing views (`ideas.js` "In TikTok drafts", `next.js`, the account history) see it with no change.
- **The slides are the render's outputs.** The send uses `outputs.filter(o => o.slide)` in order, which are 1080-wide JPEGs. It refuses when `p.status !== 'done'`, when there are 0 slides or more than 35, or when a file is missing on disk.
- **Manifest, not database, on the Worker side.** The Worker cannot read the container's SQLite. The manifest holds:
  - `{v: 1, token_sha256, expires_at, files: [basename…]}`;
  - only basenames matching `^[\w.-]+\.jpe?g$`.

  The engine writes it with `fs.writeFileSync` then `fsyncSync` before the preflight. It deletes the manifest when the publication leaves `processing` or `sending`, or after it expires (Task 8).
- **Preflight before init.**
  - The engine GETs `${PUBLIC_MEDIA_BASE}/pub/<id>/<token>/0.jpg`, up to 10 tries, 1.5 s apart, through the injected `fetch`.
  - Not 200 means the row is `failed` with "The public media host did not serve the slides (HTTP n)". Nothing reached TikTok.
  - This covers the tigrisfs upload delay, a missing route and a broken binding in one check.
- **The signature file comes from Worker vars, not code.**
  - `TIKTOK_PREFIX_SIG_PATH` and `TIKTOK_PREFIX_SIG` hold the same values as Reel Mill `worker/publish.ts:302-304` (wt). The values are public by design.
  - Vars keep app-specific values out of code and out of staging and production. `engine/verify/` serves root-level files for the main host and is not used here, because the media host never forwards `/pub/*` to the engine.
- **Legal URLs keep their `.html` form.** The TikTok portal holds `media.vetto.world/legal/privacy.html` and `/legal/terms.html` (Reel Mill files). `routes/core.js` answers both `/legal/privacy` and `/legal/privacy.html` (and the same for terms) with one handler. The text gains the photo-post, private-link and encryption lines (Task 4).
- **`is_aigc`** is sent as `carousel.anyAi(p)`. Reel Mill D144 sent `true`, and its first inbox send succeeded (D148). The brief says the API label does not apply to photo posts, so the screen also shows `ailabel.TICK`, and the choice is recorded with the existing `ailabel.record('productions', id, userId, tick)`.

## Decisions for the product owner (recommended default first; execution proceeds on the default)

1. **Who may send.** Default: membership role `owner` or `editor`. `viewer` and staff without a membership are refused. Alternative: `owner` only.
2. **What `POSTING_MODE` gates.** Default: only the new photo path. The video inbox send keeps working as today, and production needs no new var. Alternative: gate video sends too, which needs `POSTING_MODE=inbox` set on production, a production change.
3. **`env.dev` value at merge.** Default: `"off"`. Toyesh flips it to `"inbox"` after the route move and a first send to vettotest (manual step 8). Alternative: merge with `"inbox"`.
4. **Reel Mill's 3 sends a day.** Default: drop it (the brief lists only 5/24h, and the daily flow is 1 post). Alternative: keep it as a second cap.
5. **Auto-link on `PUBLISH_COMPLETE`.** Default: yes.
   - When the status refresh sees `publicaly_available_post_id`, it calls `posted.link(id, '<post id>', {userId: null, accountId})`.
   - The ledger records the posted event there, and metrics and checkpoints start without Toyesh pasting a link.
   - Alternative: prefill the link field only.
6. **Checkpoint timing.** Default: keep the 6-hour wake. Each checkpoint stores its real age (24-30 h for "24h"), and it is marked `late` past mark + 12 h (+ 24 h for 7 d). Alternative: an hourly cron on `env.dev` only, which costs more container wake-ups.
7. **A carousel flagged "Check before posting"** (carousel port). Default: the send needs an extra tick, "I checked the slides", which is recorded on the publication. Alternative: block until repainted.
8. **`is_aigc` on photo posts.** Default: `anyAi(p)`, as decided above. Alternative: always `true`, as in Reel Mill.
9. **Token fail-closed scope.** Default: only when posting is on. Alternative: always in real mode, which would break a production copy that has no `ENGINE_SECRET_KEY`. Nobody can check production's secrets from here.

## Out of this plan

- Direct posting (L3), privacy options sent to TikTok, and Reel Mill's PNG→JPEG conversion (vetto already renders JPEG).
- Video posts by `PULL_FROM_URL`. Video keeps `FILE_UPLOAD` (`lib/tiktok.js` `uploadDraft`).
- Any change to staging or production config, routes or data. That includes the old `/tiktok…txt` root verification file in `engine/verify/`.
- The ledger captures themselves (#214), the learning jobs that read checkpoints, and the carousel checker.
- The DNS and custom-domain move (manual, listed below).

---

## Waves and parallelism

| Wave | Tasks | Notes |
|---|---|---|
| A | 1, 3, 4 | Parallel, with disjoint files. Task 1 owns `secrets.js` and the token half of `tiktok.js`. Task 3 owns `cloudflare/`. Task 4 owns the legal block of `routes/core.js`. |
| B | 2, 5 | Parallel. Task 2 owns the photo half of `tiktok.js` (after Task 1). Task 5 creates `lib/publish.js` and edits `lib/brand.js` and `lib/doctor.js`. |
| C | 6, 9 | Parallel. Task 6 extends `lib/publish.js`. Task 9 owns `lib/checkpoints.js` and edits `lib/brand.js` (after Task 5) and `lib/scheduler.js`. |
| D | 7, 8 | Parallel. Task 7 owns `routes/publish.js` and edits `server.js` and `routes/carousels.js`. Task 8 extends `lib/publish.js` and edits `lib/scheduler.js` (after Task 9). |
| E | 10 | Docs, runbook, PR notes, full suite. |

**Shared-file watch inside this plan:**
- `lib/tiktok.js`: Task 1 (A), then Task 2 (B).
- `lib/brand.js`: Task 5 (B), then Task 9 (C). Each adds one line to `BRAND_TABLES`.
- `lib/scheduler.js`: Task 9 (C), then Task 8 (D). Both edit `pullAllMetrics`. The final order of steps is `publish.refreshOpen` → `sprints` → `posted.pullAll` → `checkpoints.capture`.
- `lib/publish.js`: Tasks 5, 6 and 8, one wave each.

---

### Task 1: Row-bound token sealing (`enc:v2`) and fail-closed when posting is on

**Files:**
- Modify: `engine/lib/secrets.js`
- Modify: `engine/lib/tiktok.js`: only `saveTokens`, `sealStoredTokens`, `tokensInClear`, `accessToken`, `disconnect` and the `ACCESS`/`REFRESH` constants.
- Create: `engine/test/secrets.test.js`
- Run: `engine/test/tiktok-accounts.test.js`, `engine/test/contracts.test.js`, `engine/test/tiktok-page.test.js`, `engine/test/connections.test.js`

**Interfaces:**
- Produces:
  - `seal(plain, field, bind = null)`: with `bind` (a string), it writes `enc:v2:<iv>:<tag>:<data>` with AAD `${field}:${bind}`. Without `bind`, it writes `v1` as today, for other callers.
  - `open(value, field, bind = null)`: reads `v1` (AAD `field`) and `v2` (AAD `${field}:${bind}`). A `v2` value with no `bind` throws `SecretError`.
  - `isSealed(v)` matches both prefixes. `isV1(v)` is new.
  - `requireKeyWhenPosting()`: throws `SecretError('Posting is on, so ENGINE_SECRET_KEY must be set…')` when `postingOn()` and `keyStatus() !== 'set'`.
  - `postingOn()` reads `process.env.POSTING_MODE === 'inbox'`. Task 5's `postingMode()` reads the same variable, so `secrets.js` does not import `publish.js`.
- In `lib/tiktok.js`:
  - `bindOf(row) = `${row.brand_id}:${row.open_id}``.
  - `saveTokens` calls `secrets.requireKeyWhenPosting()` for `mode === 'real'` before writing, and seals with `bindOf({brand_id: B(), open_id: t.open_id})`.
  - `accessToken` and `disconnect` open with `bindOf(a)`.
  - `sealStoredTokens` also re-seals `v1` values to `v2`, row by row. Each row's own `brand_id` and `open_id` come from the query, which is still `/* every brand */`. The start-up line counts both kinds of change.
  - `tokensInClear` is unchanged in meaning.

- [ ] **Step 1: Write the failing tests** in `test/secrets.test.js`. Set a 32-byte base64 key in `process.env` before the import.
  - `v2 round trip`: `open(seal('tok', 'f', '2:abc'), 'f', '2:abc') === 'tok'`.
  - `v2 moved to another brand fails`: `open(seal('tok','f','2:abc'), 'f', '3:abc')` throws `SecretError`.
  - `v1 still opens`: `open(seal('tok','f'), 'f') === 'tok'`.
  - `v2 without bind throws`.
  - `posting on without key refuses`: set `POSTING_MODE='inbox'` and `ENGINE_SECRET_KEY=''`. Then `requireKeyWhenPosting()` throws. With `POSTING_MODE` unset it does not.
  - `start-up re-seals v1 to v2`:
    1. Insert a `tiktok_accounts` row with `v1` values (through `withBrand(1, …)`).
    2. Call `tiktok.sealStoredTokens()`.
    3. The row's values start with `enc:v2:`, and `tiktok.accessToken(row.id)` returns the plain token. Set `expires_at` in the future so no refresh call is made.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/secrets.test.js`. Expected: FAIL (`seal` ignores `bind`).
- [ ] **Step 3: Implement.** Keep the current `v1` code path byte-for-byte for reading. `v2` differs only in the prefix and the AAD.
- [ ] **Step 4: Run** `test/secrets.test.js`, `test/tiktok-accounts.test.js`, `test/contracts.test.js`, `test/tiktok-page.test.js` and `test/connections.test.js`. Expected: PASS. Those files run with no key and posting off, so behaviour is unchanged.
- [ ] **Step 5: Commit** `git add engine/lib/secrets.js engine/lib/tiktok.js engine/test/secrets.test.js && git commit -m "TikTok tokens: row-bound sealing (enc:v2), fail closed when posting is on"`

### Task 2: TikTok photo calls (creator_info, photo init, status passthrough)

**Files:**
- Modify: `engine/lib/tiktok.js`. Add a section after "Content Posting API: upload to drafts (inbox)" and touch nothing else.
- Create: `engine/test/tiktok-photo.test.js`

**Interfaces:**
- Produces:
  - `creatorInfo(which) → {creator_nickname, creator_username, privacy_level_options: string[], comment_disabled}`.
    - It POSTs `/v2/post/publish/creator_info/query/` with `{}` and normalises `privacy_level_options` to an array (Reel Mill `tiktok.ts:180-183`).
    - Demo: `{creator_nickname: 'Demo account', privacy_level_options: ['SELF_ONLY', 'PUBLIC_TO_EVERYONE'], comment_disabled: false}`.
  - `photoInitBody({title, description, imageUrls, isAigc})`, a pure function. It returns exactly `{media_type:'PHOTO', post_mode:'MEDIA_UPLOAD', is_aigc, post_info:{title, description}, source_info:{source:'PULL_FROM_URL', photo_images: imageUrls, photo_cover_index: 0}}`. This is Reel Mill `tiktok.ts:199-217` with the inbox branch only.
  - `initPhotoPost(which, p) → publish_id`. It POSTs `/v2/post/publish/content/init/` and throws `TikTokError('TikTok returned no publish_id')` when the answer has none. It never retries. Demo: insert a `demo_videos` row (as `uploadDraft` does) and return `demo_pub_<hex>`.
  - `publishStatus` is unchanged. Its real answer already passes `publicaly_available_post_id` through (TikTok's spelling). The demo answer gains `publicaly_available_post_id: [v.id]` when `posted`.
  - `hasScope(which, s)`: splits `scope` on commas or whitespace.

- [ ] **Step 1: Write the failing tests.** Stub `globalThis.fetch`, recording URL and body; set `TIKTOK_CLIENT_KEY` and a real-mode account row as `tiktok-accounts.test.js` does.
  - `photoInitBody` deep-equals the expected object for 3 URLs.
  - `initPhotoPost` POSTs once to `/v2/post/publish/content/init/` with that body and the Bearer token. An error answer throws `TikTokError` after 1 call. An answer with no `publish_id` throws.
  - `creatorInfo` returns `privacy_level_options: []` when TikTok omits the field.
  - In demo mode, `initPhotoPost` then `simulatePost` gives a `publishStatus` of `PUBLISH_COMPLETE` with an id.
  - No test leaves the stub (the setup's no-network rule).
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/tiktok-photo.test.js`. Expected: FAIL (no export).
- [ ] **Step 3: Implement** with the existing `call()` and `accessToken()`.
- [ ] **Step 4: Run** `test/tiktok-photo.test.js` and `test/tiktok-accounts.test.js`. Expected: PASS.
- [ ] **Step 5: Commit** `git add engine/lib/tiktok.js engine/test/tiktok-photo.test.js && git commit -m "TikTok photo post calls: creator_info, PULL_FROM_URL init (inbox only)"`

### Task 3: Dev Worker public media host (`media.vetto.world`)

**Files:**
- Create: `cloudflare/src/media-host.js`
- Modify: `cloudflare/src/index.js`. In `fetch`, before `sendToEngine`, add `const m = await mediaHost(request, env, r => sendToEngine(() => getContainer(env.ENGINE), forwarded(r), env.VERSION?.timestamp)); if (m) return m;`.
- Modify: `cloudflare/wrangler.jsonc`, the `env.dev` block only:
  - `"routes": [{ "pattern": "media.vetto.world", "custom_domain": true }]`
  - `"r2_buckets": [{ "binding": "PUB_FILES", "bucket_name": "vetto-dev" }]`
  - vars:
    - `PUBLIC_MEDIA_HOST: "media.vetto.world"`
    - `PUBLIC_MEDIA_BASE: "https://media.vetto.world"` (the engine reads it too)
    - `PUB_PREFIX: "files/data/uploads/"`
    - `TIKTOK_PREFIX_SIG_PATH` and `TIKTOK_PREFIX_SIG`, the two values at Reel Mill `worker/publish.ts:303` (wt)
    - `POSTING_MODE: "off"`
    - `TIKTOK_SCOPES: "user.info.basic,user.info.stats,video.list,video.upload,video.publish"` (the scopes of the sandbox app, D147)
  - Each var gets a comment in the file's style.
- Create: `cloudflare/test/media-host.test.js`

**Interfaces:**
- Produces `mediaHost(request, env, forward) → Promise<Response|null>`:
  - `null` when `!env.PUB_FILES || !env.PUBLIC_MEDIA_HOST || new URL(request.url).hostname !== env.PUBLIC_MEDIA_HOST`. The request then goes on as today.
  - Methods other than GET or HEAD → 404.
  - `pathname === env.TIKTOK_PREFIX_SIG_PATH` → 200, `text/plain`, with the signature.
  - `/legal/` prefix → `forward(request)`.
  - `/^\/pub\/(pub_[a-f0-9]{16,40})\/([0-9a-f]{64})\/(\d{1,2})\.jpg$/` → the steps below. Any failure → `404 Not found`:
    1. Read `${PUB_PREFIX}pub/<id>.json` and parse it.
    2. Check `v === 1`.
    3. Check `sha256hex(token) === token_sha256`.
    4. Check `Date.now() < Date.parse(expires_at)`.
    5. Check `n < files.length`.
    6. Check `files[n]` matches `^[\w.-]+\.jpe?g$`.
    7. Read `${PUB_PREFIX}${files[n]}` and answer `200 image/jpeg`, `cache-control: no-store`.
  - Anything else on the host → 404.
  - `sha256hex` uses `crypto.subtle`.
- The file imports nothing from `@cloudflare/containers`, so `node --test` runs it without the Workers runtime.

- [ ] **Step 1: Write the failing tests.**
  - Set-up:
    - A fake bucket `{get: async k => store.has(k) ? {body: …, text: async () => …} : null}`.
    - A fake `forward` that records calls and returns `new Response('engine')`.
    - `env = {PUB_FILES, PUBLIC_MEDIA_HOST: 'media.test', PUB_PREFIX: 'files/data/uploads/', TIKTOK_PREFIX_SIG_PATH: '/pub/tiktokX.txt', TIKTOK_PREFIX_SIG: 'tiktok-developers-site-verification=X'}`.
  - Cases:
    - (a) Another host → `null`.
    - (b) No binding → `null`.
    - (c) Signature path → 200 with the exact body.
    - (d) `/legal/privacy.html` → forwarded once.
    - (e) A good token → 200 `image/jpeg` with the slide bytes.
    - (f) Each of: a wrong token, an expired manifest, `n` out of range, a manifest file name `../db/engine.db`, a missing manifest, a missing slide → 404. None calls `forward`.
    - (g) `/`, `/b/x/`, `/api/radar`, `/static/app.js` and `POST /pub/...` → 404, with no `forward`.
    - (h) The top level and `env.staging` of `wrangler.jsonc` have no `r2_buckets` and no `PUBLIC_MEDIA_HOST`. Strip `//` comments, then `JSON.parse`.
- [ ] **Step 2: Run** `cd cloudflare && node --test 'test/*.test.js'`. Expected: FAIL (no module).
- [ ] **Step 3: Implement.** Keep `index.js`'s change to the one line plus its import.
- [ ] **Step 4: Run** the same command. Expected: PASS, including `engine-fetch.test.js`. Then check that the top-level and staging blocks are unchanged: run `git diff cloudflare/wrangler.jsonc` and confirm the hunks fall inside `"dev": {`.
- [ ] **Step 5: Commit** `git add cloudflare/ && git commit -m "Dev Worker: media.vetto.world serves /pub slides from R2 behind a per-send token, the TikTok signature and /legal"`

### Task 4: Legal pages for the TikTok portal URLs

**Files:**
- Modify: `engine/routes/core.js`, only the two `/legal/*` handlers at lines 187-203.
- Create: `engine/test/legal.test.js`

**Interfaces:**
- `core.get(['/legal/privacy', '/legal/privacy.html'], …)`, and the same for terms.
- The privacy text adds, in vetto's plain style and with no brand or person name:
  - photo posts and the TikTok drafts inbox;
  - images reached by TikTok through a private link that expires 2 hours after the send;
  - TikTok tokens encrypted at rest;
  - nothing posted without a person's action in the TikTok app.

  Keep "write to the Vetto team". Add no email address: the operator contact is Toyesh's portal choice (Reel Mill D148).

- [ ] **Step 1: Write the failing test.** Start the app as `brand-side-routes.test.js` does. With no session cookie, `GET /legal/privacy.html` and `GET /legal/terms.html` answer 200, and the bodies match `/private link/` and `/2 hours/`. `findForbidden(body)` from `test/brand1-words.js` is `[]`.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/legal.test.js`. Expected: FAIL (404 on `.html`).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `test/legal.test.js`, `test/leftover.test.js` and `test/brand-side-routes.test.js`. Expected: PASS.
- [ ] **Step 5: Commit** `git add engine/routes/core.js engine/test/legal.test.js && git commit -m "Legal pages answer their .html URLs and describe photo posts and the private image link"`

### Task 5: Publish rules, the `publications` table and the guards

**Files:**
- Create: `engine/lib/publish.js`
- Modify: `engine/lib/brand.js` (add `'publications'` to `BRAND_TABLES`)
- Modify: `engine/lib/doctor.js` (`ENV`: `POSTING_MODE` and `PUBLIC_MEDIA_BASE` in group `optional`, with one line each)
- Create: `engine/test/publish.test.js`

**Interfaces:**
- Produces, all in `lib/publish.js`:
  - Constants: `TITLE_MAX = 90`, `DESCRIPTION_MAX = 4000`, `INBOX_PER_24H = 5`, `MEDIA_TTL_MS = 2 * 3600 * 1000`, `SENDERS = ['owner', 'editor']` (PO decision 1).
  - `postingMode() → 'inbox' | 'off'`.
  - `setupMissing() → string[]`. It names `POSTING_MODE`, `PUBLIC_MEDIA_BASE`, `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` and `ENGINE_SECRET_KEY` when missing. `ENGINE_SECRET_KEY` counts as missing when `keyStatus() !== 'set'`.
  - `declaration(branded)` and `disclosureLabel(yourBrand, branded)`, verbatim from Reel Mill `publish.ts:15-26`.
  - `checkChoices(body, creator) → {choices, problems}`. This is Reel Mill `publish.ts:39-60` for inbox mode:
    - there is no "choose privacy" problem;
    - booleans arrive as form strings `'1'`;
    - `problems` adds "Tick that you checked the slides" when `body.needs_check` is set and `body.checked !== '1'` (PO decision 7).
  - Table:
    ```sql
    CREATE TABLE IF NOT EXISTS publications (
      id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), public_id TEXT NOT NULL UNIQUE,
      production_id INTEGER NOT NULL, tiktok_account_id INTEGER NOT NULL, mode TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('sending','processing','in_inbox','published','failed')),
      title TEXT NOT NULL, description TEXT NOT NULL, privacy_level TEXT, allow_comment INTEGER NOT NULL DEFAULT 0,
      disclose INTEGER NOT NULL DEFAULT 0, your_brand INTEGER NOT NULL DEFAULT 0, branded_content INTEGER NOT NULL DEFAULT 0,
      is_aigc INTEGER NOT NULL, declaration TEXT NOT NULL, checked INTEGER NOT NULL DEFAULT 0, creator_nickname TEXT,
      slide_count INTEGER NOT NULL, publish_id TEXT, tiktok_status TEXT, fail_reason TEXT, tiktok_post_ids TEXT,
      media_token_sha256 TEXT, media_expires_at TEXT, error TEXT, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS publications_account ON publications (brand_id, tiktok_account_id, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS publications_one_live ON publications (brand_id, production_id) WHERE status != 'failed';
    ```
  - `canSend(role) → boolean`.
  - `liveFor(productionId) → row | null`: a non-failed publication, or a pseudo-row `{status: 'draft sent'}` when `productions.publish_id` is set.
  - `recentSends(accountId) → number`: the count rule under "Decisions taken", within `datetime('now', '-1 day')`.
  - `sendable(p) → {ok, why, slides}`. `p.kind === 'carousel'`, `p.status === 'done'`, 1-35 slide outputs, every file present in `UPLOAD_DIR`.
  - `guard({p, role, accountId}) → void`. It throws `PublishError(status, message)` with 503 (off or setup), 403 (role), 409 (not sendable or already live) or 429 (cap), in that order.
  - `class PublishError extends Error { status }`.

- [ ] **Step 1: Write the failing tests** (`test/publish.test.js`, brand 1 via `withBrand`, demo TikTok account).
  - `postingMode`: unset, `off`, `direct` and `INBOX` → `off`; `inbox` → `inbox`.
  - `checkChoices`:
    - title 91 characters → a problem;
    - no consent → "Confirm the declaration to send";
    - `disclose` with neither box → the TikTok sentence;
    - `branded` with `SELF_ONLY` → the private-branded problem;
    - `allow_comment` when `creator.comment_disabled` → a problem;
    - privacy outside `creator.privacy_level_options` → a problem;
    - a valid body → `[]`.
  - `declaration(true)` and `declaration(false)` are the exact Reel Mill strings.
  - `guard`:
    - posting off → 503;
    - role `viewer` → 403;
    - a production that is not a carousel → 409;
    - an existing non-failed publication → 409;
    - a production with `publish_id` → 409;
    - 5 sends in 24 h (rows with `publish_at` on productions for the account) → 429;
    - a send 25 h old does not count.
  - The unique index: a second non-failed insert for the same production throws `UNIQUE`. After the first is set `failed`, a new insert passes.
  - `doctor.ENV` names `POSTING_MODE` and `PUBLIC_MEDIA_BASE`.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/publish.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `test/publish.test.js`, `test/brand-scope.test.js`, `test/brand-isolation.test.js` and the doctor's test (`grep -l "doctor" engine/test/*.test.js`). Expected: PASS.
- [ ] **Step 5: Commit** `git add engine/lib/publish.js engine/lib/brand.js engine/lib/doctor.js engine/test/publish.test.js && git commit -m "Publish rules, publications table and send guards (approvers, one live, 5 inbox sends per 24h), POSTING_MODE off by default"`

### Task 6: Send a carousel to the inbox, check its status, give up an unknown send

**Files:**
- Modify: `engine/lib/publish.js`
- Create: `engine/test/publish-send.test.js`

**Interfaces:**
- Consumes:
  - `tiktok.creatorInfo`, `initPhotoPost`, `hasScope`, `publishStatus`, `accountById` (Task 2)
  - `accounts.chosen`, `accounts.recordSend` (`lib/tiktok-accounts.js:43,57`)
  - `ailabel.record`
  - `carousel.anyAi`
  - `ledger.record` (#214)
  - `secrets.requireKeyWhenPosting`
- Produces:
  - `screen(id, {userId, role}) → {mode, setupMissing, account, creator, creatorError, sendable, canSend, needsCheck, defaults: {title, description}, limits, recent, publications, ai}`.
    - `defaults.title` is `p.title` cut to 90.
    - `defaults.description` is `posted.captionOf(p)` cut to 4000.
    - `creator` is asked only when the mode is on, the setup is complete and `hasScope(account, 'video.publish')`.
  - `sendCarousel(id, {userId, role, accountId, body}, deps = {fetch, now, sleep}) → publication row`. The order follows Reel Mill `publish.ts:146-236`:
    1. `guard`. `requireKeyWhenPosting()`. The account. In real mode, the scope `video.upload`.
    2. When `hasScope('video.publish')`, `creatorInfo`. An error stops the send with "TikTok says this account cannot post now: …" (guideline 1b).
    3. `checkChoices`, then 400 with the problems joined by "; ".
    4. `public_id = 'pub_' + 16 random hex`. `token` = 32 random bytes as hex.
    5. Insert the row with `status = 'sending'`, the token's SHA-256 and `expires_at = now + MEDIA_TTL_MS`. A UNIQUE error becomes 409 "This post is already being sent".
    6. In real mode only:
       - Write the manifest `UPLOAD_DIR/pub/<public_id>.json` and fsync it.
       - Preflight: `deps.fetch(url0)` up to 10 times, `deps.sleep(1500)` between tries. Failure → row `failed` with the error, then throw 502. Nothing reached TikTok.
    7. `initPhotoPost(account, photoInitBody({title, description, imageUrls, isAigc: anyAi(p)}))`.
       - On success: the row becomes `processing` with `publish_id`. `accounts.recordSend('productions', id, {publishId, accountId, userId})`. When the carousel is AI, `ailabel.record('productions', id, userId, body.ai_label === '1')`. Then `ledger.record({userId}, {kind: 'decide', action: 'send', subject: {type: 'production', id}, dedupeKey: `productions:${id}:send:${publishId}`, payload: {channel: 'tiktok_inbox', publish_id: publishId, account_id: account.id, media: 'photo', slides: n}})`.
       - On a `TikTokError`: the row becomes `failed` with `error` set.
       - On any other error: the row stays `sending` with `error` set. Re-throw in both cases.
       - Error text never includes the token or the URLs.
  - `mapStatus(s)`: Reel Mill `publish.ts:243-248`.
  - `refresh(publicationId) → row`:
    - `publishStatus` on the row's account;
    - update `status`, `tiktok_status`, `fail_reason`, `tiktok_post_ids` (a JSON array of strings);
    - mirror into `productions.publish_status` and `publish_error`;
    - 409 when there is no `publish_id`.
  - `abandon(publicationId, {userId, role}) → row`:
    - only `canSend(role)`;
    - only `status = 'sending'` and no `publish_id`;
    - set `failed`, and append "(given up by <user name>)" to `error`.

- [ ] **Step 1: Write the failing tests.** Brand 1. A done carousel production with 3 slide outputs whose JPEG files are written in `UPLOAD_DIR`. Real-mode account with scope `video.upload,video.publish`. A 32-byte key. `POSTING_MODE=inbox`. `PUBLIC_MEDIA_BASE=https://media.test`. Stubbed `fetch` routes `media.test` and `open.tiktokapis.com`. `sleep` is a no-op.
  - **Happy path:**
    - The init body's `photo_images` has 3 URLs. Each matches `^https://media\.test/pub/pub_[a-f0-9]{16}/[0-9a-f]{64}/[0-2]\.jpg$`.
    - The manifest exists, with `token_sha256` equal to the SHA-256 of the URL token. The DB holds no 64-hex token.
    - The row is `processing`, and `productions.publish_id` is set.
    - `learning_events` has one `send` row with `media: 'photo'`. Skip this check, with a `t.skip` reason, if `lib/ledger.js` does not exist.
  - **Preflight 404:** the row is `failed`, and TikTok was never called.
  - **TikTok refuses** (error code): the row is `failed`. A second send is allowed and makes a new row.
  - **Network error on init:** the row is `sending`. A second send → 409. `abandon` by `viewer` → 403. `abandon` by `owner` → `failed`. Then a send is allowed.
  - **The creator cannot post** (creator_info error): no row, no init call.
  - **Demo account:** no manifest, no preflight, status `processing`. Then `tiktok.simulatePost` followed by `refresh` → `published` with `tiktok_post_ids`.
  - **Leak scan:** no `access_token` value in `publications`, the manifest or `learning_events`. Scan the JSON text for the stubbed token string.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/publish-send.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `test/publish-send.test.js`, `test/publish.test.js` and `test/tiktok-accounts.test.js`. Expected: PASS.
- [ ] **Step 5: Commit** `git add engine/lib/publish.js engine/test/publish-send.test.js && git commit -m "Send a carousel to the TikTok inbox by PULL_FROM_URL: manifest, preflight, one init, status, give up"`

### Task 7: The send screen (TikTok sharing guidelines) and its routes

**Files:**
- Create: `engine/routes/publish.js`
- Modify: `engine/server.js`. Import `publishRouter` and add it to the `app.use(...)` list at line 93, after `posting`.
- Modify: `engine/routes/carousels.js`, `resultView` only. It gains one line in the "Post it" list: `<a href="/productions/${p.id}/send">Send to the TikTok inbox</a>`, shown when `publish.postingMode() === 'inbox'`.
- Create: `engine/test/publish-routes.test.js`

**Interfaces:**
- `GET /productions/:id/send` (`requireUser`; role from `req.membership.role`) renders `page(req, 'Send to TikTok', …)`. One card, top to bottom, follows Reel Mill D142 (`docs/DECISIONS.md:151`):
  - "To **<creator nickname or account label>**" and the account picker (`accountPicker` from `routes/posting.js`, already exported).
  - When posting is off or the setup is missing: "Posting is off" and the list of what is missing. No form.
  - The slide preview: the existing `/productions/:id/file/:k` images, in order.
  - Title (`maxlength=90`) and caption (`maxlength=4000`), prefilled.
  - "Who can see this post": a select from `creator.privacy_level_options` with an empty first option and no default. It is recorded only; the inbox ignores it.
  - "Allow comments": a checkbox, unchecked, and disabled when `creator.comment_disabled`.
  - "Disclose post content": unchecked. Under it, "Your brand" and "Branded content". The `disclosureLabel` line updates on submit only. No new JS: the server re-renders with the problems.
  - When the carousel is AI: the `ailabel.TICK` checkbox and `ailabel.WARNING`.
  - When `needsCheck`: "I checked the slides".
  - The consent checkbox with `declaration(branded)` verbatim.
  - One `button.primary`, "Send to TikTok inbox", disabled when `!canSend` or the cap is reached, with the reason in `small`.
  - "Sends in the last 24 hours: n of 5".
  - The history: each publication with its status, sender and time. "Check the status" when it has a `publish_id`. "Give up this send" when it is `sending` with no `publish_id`. A processing notice: "TikTok is fetching the slides. It can take a few minutes; then the draft is in the TikTok inbox."
- `POST /productions/:id/send` calls `sendCarousel` and redirects back with `ok`/`err`, as `routes/posting.js` `back()` does. A `PublishError` shows its message. Any other error shows "Not sent: <message>".
- `POST /publications/:id/status` and `POST /publications/:id/abandon` work the same way.

- [ ] **Step 1: Write the failing tests.** Use the app harness of `brand-production-routes.test.js` with brand 1, an owner session and a viewer session, a demo TikTok account and a done carousel.
  - Posting off: GET shows "Posting is off" and no `<form`. POST → redirect with `err=` naming `POSTING_MODE`.
  - Posting `inbox`, owner:
    - GET shows the declaration text, an unchecked consent box and a privacy select with an empty selected option.
    - POST without consent → `err` "Confirm the declaration".
    - POST with consent → `ok`. The history shows `processing`.
  - Viewer: the button is disabled and a POST gives a 403 message.
  - The carousel result page shows the "Send to the TikTok inbox" link only when the mode is `inbox`.
  - `test/design-system.test.js` passes, with no new colour.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/publish-routes.test.js`. Expected: FAIL (404).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `test/publish-routes.test.js`, `test/design-system.test.js`, `test/carousel.test.js`, `test/brand-production-routes.test.js` and `test/leftover.test.js`. Expected: PASS.
- [ ] **Step 5: Commit** `git add engine/routes/publish.js engine/server.js engine/routes/carousels.js engine/test/publish-routes.test.js && git commit -m "Send screen to TikTok's content sharing guidelines, with status and give-up"`

### Task 8: Status refresh in the 6-hour run, auto-link and manifest clean-up

**Files:**
- Modify: `engine/lib/publish.js`
- Modify: `engine/lib/scheduler.js`. In `pullAllMetrics`, the first step is `await step(() => publish.refreshOpen())`.
- Create: `engine/test/publish-refresh.test.js`

**Interfaces:**
- Produces `refreshOpen({now} = {}) → {checked, linked, cleaned}`:
  - It returns at once when `postingMode() === 'off'`.
  - For this brand's rows in `processing` or `in_inbox` created in the last 7 days, it calls `refresh(id)` one at a time. One failure is logged and does not stop the others (Reel Mill `publish.ts:286-292`).
  - When a row turns `published` with post ids and the production has no `tiktok_video_id`, it calls `posted.link(production_id, ids[0], {accountId: null, userId: null})` (PO decision 5). A `link` error is logged and leaves the row as it is.
  - It deletes the manifests of rows that are no longer `sending` or `processing`, or whose `media_expires_at` has passed.

- [ ] **Step 1: Write the failing tests** (demo account, so no network; `POSTING_MODE=inbox`):
  - (a) A sent carousel, then `simulatePost`, then `refreshOpen()`: the row is `published`. `productions.tiktok_video_id` is the demo video id. A `metric_snapshots` row exists, from `link`.
  - (b) An expired manifest file is deleted. A live one stays.
  - (c) `refresh` throws for one row: the next row is still checked.
  - (d) Posting off → `{checked: 0}`.
  - (e) `scheduler.pullAllMetrics` calls `refreshOpen` before `posted.pullAll`. Stub both through the existing `deps` pattern of `scheduler-tiktok.test.js`, or by checking the call order with module mocks as that file does.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/publish-refresh.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `test/publish-refresh.test.js`, `test/scheduler-tiktok.test.js`, `test/posted.test.js` and `test/checkpoints.test.js`. Expected: PASS.
- [ ] **Step 5: Commit** `git add engine/lib/publish.js engine/lib/scheduler.js engine/test/publish-refresh.test.js && git commit -m "Refresh open TikTok sends every 6 hours, link the post when TikTok publishes it, clean expired manifests"`

### Task 9: Result checkpoints at 24 h, 48 h and 7 d against the rolling median

**Files:**
- Create: `engine/lib/checkpoints.js`
- Modify: `engine/lib/brand.js` (add `'result_checkpoints'` to `BRAND_TABLES`)
- Modify: `engine/lib/scheduler.js`. In `pullAllMetrics`, after `posted.pullAll()`, add `await step(() => checkpoints.capture())`.
- Create: `engine/test/checkpoints.test.js`

**Interfaces:**
- Produces:
  - Table:
    ```sql
    CREATE TABLE IF NOT EXISTS result_checkpoints (
      brand_id INTEGER NOT NULL REFERENCES brands(id), production_id INTEGER NOT NULL, video_id TEXT NOT NULL,
      tiktok_account_id INTEGER, mark TEXT NOT NULL CHECK (mark IN ('24h','48h','7d')), posted_at TEXT NOT NULL,
      snapshot_id INTEGER NOT NULL, taken_at TEXT NOT NULL, age_h REAL NOT NULL, late INTEGER NOT NULL DEFAULT 0,
      views INTEGER, likes INTEGER, comments INTEGER, shares INTEGER, median_views REAL, median_n INTEGER NOT NULL,
      ratio REAL, PRIMARY KEY (brand_id, production_id, mark));
    ```
  - `MARKS = {'24h': 24, '48h': 48, '7d': 168}`. `LATE_AFTER = {'24h': 12, '48h': 12, '7d': 24}`. `WINDOW = 20`. `MIN_N = 3`.
  - `postedAt(p)`. It returns `tiktok_videos.created_at` for `(B(), p.tiktok_video_id)` when present, else `p.tiktok_linked_at`. SQLite's `YYYY-MM-DD HH:MM:SS` form is read as UTC.
  - `capture({now} = {}) → number of rows added`:
    - It covers every production of the brand with a `tiktok_video_id`, and each mark not yet recorded.
    - It takes the newest `metric_snapshots` row (`source = 'tiktok'`, this production) whose `taken_at >= posted_at + mark`. With none, it waits for the next pull.
    - `median_views` is the median `views` of the same brand and `tiktok_account_id` at the same mark, over the `WINDOW` latest earlier rows by `posted_at`, excluding this production. It is `null` when there are fewer than `MIN_N` (honest null). `ratio = views / median_views` when both are known.
    - It is idempotent through the primary key.
    - When `lib/ledger.js` exists, it calls `ledger.record({vetto: true}, {kind: 'outcome', action: 'checkpoint', subject: {type: 'production', id}, dedupeKey: `checkpoint:${id}:${mark}`, payload: {mark, age_h, late, views, likes, comments, shares, median_views, median_n, ratio}})`. The import is static, because #214 is merged before this runs (Sequencing). If it is not, leave the call out and note it in the PR notes.
  - `forProduction(id) → rows` and `forBrand({mark, since}) → rows`, for the learning jobs.
  - It reuses `patterns.median` (`lib/patterns.js:8`). It adds no new median helper.

- [ ] **Step 1: Write the failing tests** (brand 1 and brand 2, fixed `now`):
  - A production posted 30 h ago, with snapshots at 6, 12, 18, 24.5 and 30 h → one `24h` row, `age_h ≈ 24.5`, `late = 0`. No `48h` row.
  - A production posted 40 h ago whose first snapshot is at 39 h → `24h` with `late = 1`.
  - Median:
    - with 2 earlier posts at `24h` → `median_views = null`, `median_n = 2`;
    - with 5 → the median of those 5, and `ratio` computed;
    - with 25 → only the latest 20 count;
    - a brand 2 checkpoint never enters brand 1's median.
  - `postedAt` prefers `tiktok_videos.created_at`.
  - Running `capture()` twice adds nothing the second time.
  - `pullAllMetrics` calls `capture` after `posted.pullAll`.
- [ ] **Step 2: Run** `cd engine && node --test --import ./test/setup.js test/checkpoints.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `test/checkpoints.test.js`, `test/scheduler-tiktok.test.js`, `test/brand-scope.test.js` and `test/brand-isolation.test.js`. Expected: PASS.
- [ ] **Step 5: Commit** `git add engine/lib/checkpoints.js engine/lib/brand.js engine/lib/scheduler.js engine/test/checkpoints.test.js && git commit -m "Result checkpoints at 24h, 48h and 7d against the account's rolling median"`

### Task 10: Runbook, PR notes, full suite

**Files:**
- Modify: `system/CLOUDFLARE.md`. In the "Dev" section, add "Public media host": what the host serves, the vars, the R2 binding and the manual steps below. In the public-paths table, add `media.vetto.world /pub/*` (protection: a per-send token that expires after 2 hours) and `media.vetto.world /legal/*`.
- Create: `docs/superpowers/plans/2026-11-19-port-publish-pr-notes.md`, in the style of `2026-11-18-pr2b-pr-notes.md`.

- [ ] **Step 1:** Run the full engine suite, `cd cloudflare && node --test 'test/*.test.js'`, the leftover test and the snapshot test. Paste the pass and fail counts into the PR notes.
- [ ] **Step 2:** Run `git diff origin/main -- cloudflare/wrangler.jsonc`. Confirm that only `env.dev` changed, and record that in the PR notes.
- [ ] **Step 3:** In the PR notes, list what was skipped or not verified. At least:
  - no real TikTok call;
  - no real R2 or tigrisfs flush timing;
  - the custom domain not attached;
  - whether the Display API returns photo posts' numbers is unverified.
- [ ] **Step 4: Commit** `git add system/CLOUDFLARE.md docs/superpowers/plans/2026-11-19-port-publish-pr-notes.md && git commit -m "Port publish: dev media host runbook and PR notes"`

---

## Manual steps for Toyesh (not done by any task)

1. **Free the domain.** In the Cloudflare dashboard, open Workers, then `reelmill-preview`, then Settings, then Domains & Routes. Remove the custom domain `media.vetto.world`.
   - Reel Mill's uncommitted `wrangler.jsonc` still lists that route. In the Reel Mill wrap-up commit, either drop it or never deploy `reelmill-preview` again, or it takes the domain back.
2. **Deploy dev.** From the `dev` branch, with this work merged in: `cd cloudflare && npx wrangler deploy --env dev`. This attaches `media.vetto.world` to `vetto-engine-dev` and binds `vetto-dev` as `PUB_FILES`. The DNS record is created by the custom domain. Our role cannot edit DNS by hand (D148), so the custom domain is the only route.
3. **Check Access.** No Access application may cover `media.vetto.world`. The `vetto-engine-dev` Access app covers only `vetto-engine-dev.jetskibay.workers.dev`.
4. **Smoke test.**
   - `curl -i https://media.vetto.world/pub/<the signature file>` gives 200 with the same text as before.
   - `/legal/privacy.html` gives 200.
   - `/` gives 404.
   - `/pub/pub_0000000000000000/<64 zeros>/0.jpg` gives 404.
   - In the TikTok portal, the URL prefix `https://media.vetto.world/pub/` must still show as verified.
5. **TikTok portal (sandbox app "ReelMill").**
   - Add the redirect URI `https://vetto-engine-dev.jetskibay.workers.dev/auth/tiktok/callback`.
   - Add the AI-news account (and vettotest) as sandbox target users.
   - Keep the legal URLs on `media.vetto.world/legal/*.html`.
6. **Secrets.** Paste `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET` with `wrangler secret put … --env dev`. `ENGINE_SECRET_KEY` must be set first (the dev runbook generates it).
7. **Connect.** On dev, connect TikTok. The login and OAuth consent are yours, with the scopes in `TIKTOK_SCOPES`.
8. **Turn posting on.** Change `POSTING_MODE` in `env.dev` to `"inbox"` (a one-line PR to `dev`, then deploy).
   - Send one carousel to vettotest's inbox.
   - Check that it reaches `SEND_TO_USER_INBOX` and that TikTok fetched the slides.
   - Then use the AI-news account. Turn on the AI-generated label in the TikTok app when posting.

## Shared files (outside this plan's new files)

| File | Tasks | Also likely touched by |
|---|---|---|
| `engine/lib/tiktok.js` | 1, 2 | (none known) |
| `engine/lib/secrets.js` | 1 | (none known) |
| `engine/lib/brand.js` (`BRAND_TABLES`) | 5, 9 | learning ledger (#214), learning jobs, radar port, PR3 market (new tables) |
| `engine/lib/doctor.js` (`ENV`) | 5 | radar port (treg key), learning jobs, PR3 |
| `engine/lib/scheduler.js` (`pullAllMetrics`) | 8, 9 | radar port (daily search), learning jobs (nightly job) |
| `engine/server.js` (router list, line 93) | 7 | radar port, carousel+judge port, learning jobs (new routers) |
| `engine/routes/carousels.js` (`resultView`, one line) | 7 | carousel+judge port (checker, repaint, pick bar), ledger (#214) |
| `engine/routes/core.js` (legal handlers only) | 4 | PR3 market (if it touches core pages) |
| `cloudflare/wrangler.jsonc` (`env.dev` only) | 3 | any plan that adds a dev var or binding |
| `cloudflare/src/index.js` (one line in `fetch`) | 3 | (none known) |
| `system/CLOUDFLARE.md` ("Dev" section, public paths table) | 10 | radar port, learning jobs (runbook lines) |

Read, not edited:
- `lib/ailabel.js` (`record`, `TICK`, `WARNING`)
- `lib/tiktok-accounts.js` (`chosen`, `recordSend`, `label`)
- `lib/posted.js` (`link`, `captionOf`)
- `lib/carousel.js` (`anyAi`, `slidesOf`, and `needsCheck` if the carousel port adds it)
- `lib/ledger.js` (#214)
- `lib/patterns.js` (`median`)
- `routes/posting.js` (`accountPicker`)

## Risks

- **tigrisfs upload delay.** A slide or manifest written through the mount may not be in R2 yet when TikTok pulls. The preflight GET catches this before the init call. A slow mount means a failed send with a clear message, never a broken draft.
- **The Worker's R2 binding can write the whole `vetto-dev` bucket,** including the database replica. The code only calls `get` on two key shapes, and Task 3 tests that `..` and names with a slash are refused. Workers has no read-only R2 binding.
- **Custom domain clash.** Deploying `env.dev` before the domain is removed from `reelmill-preview` fails, or moves it. A later Reel Mill deploy takes it back (manual step 1).
- **The rate count is per vetto account row.** It is not per TikTok user across brands: two brands connecting the same TikTok user would each count to 5.
- **Photo posts and the Display API.** Whether `video/query` returns a photo post's numbers is not verified. If it does not, auto-link (Task 8) succeeds but no numbers arrive, and the checkpoints stay empty for photo posts. Check on the first real post. The fallback is the dashboard pull (`tiktok_video_snapshots`) or typed numbers.
- **Overlap with the learning-jobs plan** on checkpoints and outcome events. The controller should assign ownership (this plan proposes it owns them).
- **Order with #214.** If the ledger is not merged, Tasks 6 and 8 lose their capture. Hold them (see Sequencing).
