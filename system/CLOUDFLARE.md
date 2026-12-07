# Vetto on Cloudflare

The engine runs on Cloudflare, not on the Mac. This file tells how it is built, how to deploy it and what it costs. It replaces the Ubuntu and Caddy plan in `DEPLOY.md` (that file stays for the env var table and the data list).

## How it is built

| Part | What it is |
|---|---|
| `Dockerfile` (repository root) | One image: the engine, Hypit 0.2.17 with its render browser, ffmpeg, Google Chrome, yt-dlp, whisper-cli with the small model, heif-convert, zip, git, sqlite3, Litestream, tigrisfs. Linux, amd64. |
| `cloudflare/container/start.sh` | The container's first process. It mounts the R2 files, restores the database from R2 (or imports the one a cut-over left in `files/import/`), writes the Hypit profile for the account, then runs `engine/scripts/up.js` under Litestream. |
| `cloudflare/container/litestream.yml` | Where Litestream streams the database: the folder of the bucket that `files/db-replica` names (`db/engine.db` when there is none). |
| `cloudflare/src/index.js` | The Worker. Every request goes to one Container (`VettoEngine`). The Worker sets `X-Forwarded-For` and `X-Forwarded-Proto` itself; the engine trusts one hop (`ENGINE_TRUST_PROXY=1`). |
| `cloudflare/wrangler.jsonc` | The config. The top level is production (`vetto-engine`); `--env staging` is the test copy (`vetto-engine-staging`). |
| `engine/lib/health.js`, `GET /health` | Tells the Worker if work is running: background jobs, productions, character swaps, child processes. |

Addresses (`vetto.world`, bought on Cloudflare Registrar 28 Oct 2026, in the same account):
- staging: `https://staging.vetto.world`
- production: `https://vetto.world`

The workers.dev addresses (`vetto-engine-staging.jetskibay.workers.dev`, `vetto-engine.jetskibay.workers.dev`) still work, behind the same Access. `PUBLIC_BASE_URL` is the vetto.world one, so every link the engine makes and every clip address it gives Replicate uses it.

### Sleep

The container sleeps after 30 minutes without requests, but only when `/health` says `busy: false`. A sleeping container costs nothing. A cron wakes it every 6 hours (minute 17), so the engine's own scheduler runs: TikTok metrics, the knowledge base, Monday tensions. A second cron runs every 5 minutes and wakes it only when a scheduled TikTok post is due: the engine writes the time of the next due post to `files/data/next-due.json` in its bucket (`container/start.sh` links `data/next-due.json` to it), and the Worker reads that object through the `ENGINE_FILES` R2 binding (`cloudflare/src/due.js`). No object, an unreadable one, or a later time means no wake. A post goes out within a minute of the container waking: the engine's due-post job runs every minute and on every tick. Environments do not inherit `triggers`, so production, staging and dev each list both crons, and each has the `ENGINE_FILES` binding on its own bucket (read only by the Worker; the media bucket `PUB_FILES` stays dev only). Scheduled posts, the claim, and the direct-post setting are in `system/TIKTOK-POSTING.md`.

## Data

The container's disk is wiped on every restart, sleep and deploy. So everything that must last is in one R2 bucket per environment: `vetto-staging`, `vetto-production`.

| What | Where in the bucket | How |
|---|---|---|
| The database (`/data/engine.db`, SQLite) | `db/` | Litestream streams every change to R2 (every 5 seconds) and restores the database at each start. |
| Uploads, Radar packs, clean clips, thumbnails, `winning-ads.json` | `files/data/` | tigrisfs mounts `files/` at `/mnt/files`; the engine's folders are links into it. |
| Hypit's productions, results and fonts (`production/hypit/productions/engine`, `.hypit/results`, `assets/`) | `files/hypit/` | the same mount |

The creative media of `creative/` (about 5.5 GB) is not needed: the engine reads only the `.md` notes there, and they are in the image. The media stays an archive.

These stay on the local disk and are lost at each restart, by design: `swap-tmp/` (clips Replicate fetches once), `backups/` (Litestream replaces them), the knowledge base clone (pulled again from GitHub at the first scheduler run, 20 seconds after the start; the notes themselves stay in the database).

Why SQLite and not D1 (decided 28 Oct 2026): the engine makes about 1,000 synchronous queries and 41 transactions with code between their statements. D1 is asynchronous and has no such transactions, so it meant rewriting the engine. SQLite with Litestream needs no change, and the Mac's database is copied as it is. If Vetto later serves many brands from many Workers, the same SQLite file imports into D1.

Limits:
- One container only: SQLite has one writer. `max_instances` stays 1.
- A hard crash loses at most the last 5 seconds of changes. A normal stop (sleep, deploy) syncs everything first.
- A start takes a few seconds more: the database is downloaded first.

### Restore an older copy

Litestream keeps a full copy each day for 30 days, plus every change in between. To see what a restore would do, on any machine with Litestream and the bucket's keys:

```sh
DB_REPLICA=$(rclone cat r2:vetto-production/files/db-replica) \
  litestream restore -config cloudflare/container/litestream.yml -timestamp 2026-10-28T09:00:00Z -dry-run /data/engine.db
```

Drop `-dry-run` and add `-o old.db` to get that copy as a file. Rolling the live database back to it is not rehearsed yet (still to do, below): do not try it on production first.

### Import a database (the cut-over)

1. Stop the engine that writes the database (the Mac). Copy its `engine.db` and the data folders.
2. Upload the folders to `files/`, and the database last, to `files/import/engine.db`.
3. Restart the container (for example `wrangler secret put` of any value, then delete it).

At start, `start.sh` checks the file (`PRAGMA integrity_check`), streams it to a new folder `db/import-<UTC time>`, writes that name to `files/db-replica` and deletes the import file. The old replica stays in the bucket: to go back, write its name to `files/db-replica` and restart. Rehearsed on staging, 28 Oct 2026.

## Deploy

Docker Desktop must run (`open -a Docker`): wrangler builds the image locally and pushes it to Cloudflare's registry.

```sh
cd cloudflare
npm ci
npx wrangler deploy --env staging      # the test copy, always first
npx wrangler deploy                    # production, only after staging works
```

Always deploy to staging first. Check it works. Only then deploy to production.

Roll back the Worker code with `npx wrangler rollback [--env staging]`. A rollback does not roll back the data.

## Dev

A third copy, `vetto-engine-dev` (`--env dev`), is the testbed for the learning loop and the second brand (an AI-news TikTok account). It is deployed by hand from the long-lived `dev` branch, never by CI; fixes go back to main as pull requests.

- Address: `https://vetto-engine-dev.jetskibay.workers.dev`, behind its own Access application (Toyesh only). No email key: sign-in is Access only.
- Data: its own bucket `vetto-dev` and its own R2 token. The database starts empty; brand 1 exists (the code seeds it) but is not used.
- Secrets: `SESSION_SECRET` and `ENGINE_SECRET_KEY` are generated and piped into `wrangler secret put --env dev`, never printed. The R2 keys, the model key and the TikTok keys are pasted by Toyesh.
- Paid video is off (`ENGINE_PRODUCE_MONTHLY_USD=0`). Nothing in dev touches staging or production data.

```sh
cd cloudflare
npx wrangler deploy --env dev          # from the dev branch only
```

### Public media host (`media.vetto.world` on dev, `media-staging.vetto.world` on staging)

TikTok's inbox photo post pulls each slide from a public URL whose prefix is verified in the TikTok portal (`PULL_FROM_URL`). The dev Worker answers that host itself, before the container (`cloudflare/src/media-host.js`):

- `/pub/<brand_id>/<public_id>/<token>/<n>.jpg` or `.mp4`: one slide or one video of one send (Instagram and TikTok pull video by URL). The engine writes a manifest per send (`uploads/pub/<public_id>.json`: the token's sha256, the expiry, the file names). The Worker reads it and the slide from R2 (`PUB_FILES`, bucket `vetto-dev`), checks the token hash, the expiry (2 hours) and the file name, and answers `image/jpeg` or `video/mp4` with `no-store`. A `.mp4` also answers `Range` requests (`206` with `Content-Range`, `416` past the end, `Accept-Ranges: bytes`, `HEAD` gives the size), because the platforms read video in parts. The file named in the manifest must match the extension of the URL. Any failure is `404 Not found`. The token is never stored, only its hash.
- The TikTok signature file at `TIKTOK_PREFIX_SIG_PATH`, for the URL prefix check.
- `/legal/*`: forwarded to the engine (the privacy and terms pages the TikTok portal names).
- Anything else on the host: 404. The app itself is never reachable there.

Vars, in `env.dev` and `env.staging` (`cloudflare/wrangler.jsonc`; the staging host is `media-staging.vetto.world`, bucket `vetto-staging`): `PUBLIC_MEDIA_HOST`, `PUBLIC_MEDIA_BASE` (the engine reads it too), `PUB_PREFIX`, `TIKTOK_PREFIX_SIG_PATH`, `TIKTOK_PREFIX_SIG`, `POSTING_MODE` (`off` until the first test send; `inbox` sends drafts, `direct` posts and asks TikTok for `video.publish`), `TIKTOK_AUDITED` (leave unset until TikTok has audited the app: direct posts are then private) and `TIKTOK_SCOPES`. Production has none of them (and no `PUB_FILES` bucket binding). On staging `TIKTOK_PREFIX_SIG_PATH` and `TIKTOK_PREFIX_SIG` are empty placeholders until the TikTok portal gives a signature for `https://media-staging.vetto.world/pub/`; `POSTING_MODE` is not set there, and `TIKTOK_SCOPES` is a secret.

Manual steps (not done by code):
1. Remove the custom domain `media.vetto.world` from the Reel Mill Worker `reelmill-preview` (Workers, Settings, Domains & Routes).
2. Deploy dev from the `dev` branch. The custom domain route attaches the host and makes its DNS record.
3. Check that no Access application covers `media.vetto.world`.
4. Smoke test: the signature file gives 200 with the same text as before, `/legal/privacy.html` gives 200, `/` gives 404, `/pub/pub_0000000000000000/<64 zeros>/0.jpg` gives 404. The TikTok portal still shows the prefix `https://media.vetto.world/pub/` as verified.
5. In the TikTok portal (sandbox app): add the dev redirect URI `https://vetto-engine-dev.jetskibay.workers.dev/auth/tiktok/callback` and the sandbox target users.
6. Paste `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET` (`wrangler secret put … --env dev`), after `ENGINE_SECRET_KEY`: with posting on, the engine refuses to store TikTok tokens or send without it.
7. Connect TikTok on dev, then set `POSTING_MODE` to `inbox` (a one-line PR to `dev`) and send one carousel to the test account's inbox.

Staging media host, manual steps (not done by code):
1. Deploy staging (merge into `main`). The custom domain route attaches `media-staging.vetto.world` and makes its DNS record.
2. Check that **no Access application covers `media-staging.vetto.world`**: the applications `vetto-engine-staging` and `vetto-engine-staging public` name `staging.vetto.world` and the workers.dev host only, so check that no wildcard or a "whole zone" rule reaches the new host. Instagram and TikTok cannot sign in.
3. Smoke test: `/` gives 404, `/pub/1/pub_0000000000000000/<64 zeros>/0.mp4` gives 404, `/legal/privacy.html` gives 200.
4. For TikTok: in the portal (URL properties) verify `https://media-staging.vetto.world/pub/`, put the signature file path and body in `TIKTOK_PREFIX_SIG_PATH` and `TIKTOK_PREFIX_SIG` of `env.staging`, and deploy.

## Secrets

Secrets are set per environment, never written in a file of the repository. Each command asks for the value:

```sh
npx wrangler secret put APP_PASSWORD --env staging
npx wrangler secret put TIKTOK_BIZ_APP_ID --env staging
npx wrangler secret put TIKTOK_BIZ_APP_SECRET --env staging
npx wrangler secret put TIKTOK_REQUEST_STATS --env staging   # optional flag: 1
```

The engine reads every plain value of the Worker (vars and secrets) as an environment variable.

A running container keeps the values it started with. After a `wrangler secret put` (or a changed var), the next page load restarts it with the new values, if the engine is idle; that load takes about 10 seconds. Cloudflare keeps the engine's Durable Object on the Worker version it started with, so the object never sees the new values itself: the Worker sends when its version was made, an object on an older version is reset, and the fresh object starts the container again if the values changed (`cloudflare/src/engine-fetch.js`). A deploy that changes only the Worker's code resets the object the same way, but keeps the container. Uploads and forms never trigger it, and a busy engine is checked again at the next page load. Check the login page after a password change: it says "Nobody can log in yet" while the engine has no `APP_PASSWORD`.

| Name | Staging | Production | What it is |
|---|---|---|---|
| `SESSION_SECRET` | yes | yes | Signs the login cookie. Random, 32 bytes. |
| `ENGINE_SECRET_KEY` | yes | yes, a new one | Encrypts the TikTok tokens in the database. The Mac never had one (its `engine.env`, 28 Oct 2026), so its tokens are in clear and still read with any key; new ones are sealed. If the Mac gets a key before the cut-over, production must use that same key. |
| `APP_PASSWORD` | yes | until each person has their own | The team's shared password. |
| `ANTHROPIC_API_KEY` | own staging key | own production key | Claude. Without it, demo mode. |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | later | yes | Paid images and videos through Hypit. |
| `REPLICATE_API_KEY` | later | yes | Character swap (Kling). |
| `ENGINE_KB_TOKEN` | no | no | Only if the ADC knowledge base's English edition (`hornyshepard/adc-knowledge-base-en`) becomes private again: both editions are public since Nov 2026, so staging pulls them with no token (`ENGINE_KB_SYNC` is on there). A fine-grained GitHub token: that one repository, Contents read-only. Git gets it as a header for github.com, never in a file. |
| `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | never | yes | Staging must never post to TikTok. |
| `TIKTOK_BIZ_APP_ID`, `TIKTOK_BIZ_APP_SECRET` | later | yes | The TikTok for Business developer app (one app for ads and organic). Brand owners connect their accounts on `/tiktok` with it. Without both, the connect buttons run in demo mode. Staging can use its own app, or none (demo). |
| `TIKTOK_REQUEST_STATS` | never | `1`, once TikTok approves `user.info.stats` | Optional flag, not a secret. Asks for the followers scope at TikTok sign-in. Leave it unset until the approval: an unapproved scope can make every sign-in fail. Each account signs in again after it is set. Ignored when `TIKTOK_SCOPES` is set. |
| `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` | yes, once the Meta app is made (system/INSTAGRAM.md) | later | The Instagram app of the Meta app (Instagram API with Instagram Login). Without both, the Instagram card on the Connect page says which is missing and nothing is connected. Staging needs `ENGINE_SECRET_KEY` set too: with it unset the tokens would be stored in clear. |
| `ENGINE_TIKTOK_ADS_TOKEN` | never | when the team says so | The TikTok Ads developer app's access token: the Launch buttons on the Ad plan page create, turn on and pause paid campaigns (system/TIKTOK-ADS.md section 10). Staging must never spend. |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | yes | yes | The R2 key for this environment's bucket only (R2 → Manage API tokens → Create User API Token, Object Read & Write). The container does not start without them. |

## Cost

Containers are paid on Workers Paid. The account's monthly allowance is shared with the other projects on it: 25 GiB-hours of memory, 375 vCPU-minutes, 200 GB-hours of disk. Above that:
- memory: 0.0000025 USD per GiB-second, for the time the container is awake;
- CPU: 0.000020 USD per vCPU-second, only when it works;
- disk: 0.00000007 USD per GB-second.

One `standard-2` (1 vCPU, 6 GiB, 12 GB) costs about 0.06 USD per hour awake, plus up to 0.07 USD per hour of full CPU. Staging awake 2 hours a day: about 4 USD a month. Production awake 12 hours a day: about 20 to 30 USD a month. Paid models (Seedance, Kling, Claude) are billed apart, as before.

Source: https://developers.cloudflare.com/containers/pricing/

## Cloudflare Access

Access asks for a one-time email code before anyone reaches the app. These paths stay public, because something without a login calls them:

| Path | Who calls it | Its own protection |
|---|---|---|
| `/api/radar`, `/api/clean`, `/api/footage` | the iPhone Shortcuts | the user's API token (`Authorization: Bearer`) |
| `/swap-tmp/*` | Replicate (Seedance, Kling, Pruna) fetching a clip | a random name, deleted after the call |
| `/d/*` | visitors of a drop page | rate limits |
| `/api/v1/*` | Claude and other agents, through the Vetto MCP (`engine/routes/api.js`, `tools/vetto-mcp`) | a brand key (a membership's own token, made on Signal → Experiments), `Authorization: Bearer`; viewers read, owners and editors write; 120 calls a minute |
| `/go/*` | people tapping a tracked link in a bio or an ad (`engine/routes/links.js`) | none needed: it only counts the tap and redirects; at most 5 counted taps an hour per address and link, bots not counted, no IP kept |
| `/p/*` | panel members | the member's token in the link |
| `/legal/*` | TikTok's app review, the drop pages | none, public text |
| `media.vetto.world /pub/*` (dev only) | TikTok pulling the slides of an inbox send | a per-send token, checked against its hash, that expires after 2 hours |
| `media.vetto.world /legal/*` (dev only) | TikTok's app review | none, public text |
| `media-staging.vetto.world /pub/*` (staging) | Instagram and TikTok pulling the video and slides of a send | the same per-send token and 2 hour expiry. The whole host must stay outside Access |
| `media-staging.vetto.world /legal/*` (staging) | the TikTok portal's check | none, public text |
| `/tiktokPUYffIZpmVRCFhi4HdKjqRoN5cS99Nyf.txt` | TikTok's domain check (`engine/verify/`) | none |
| `/welcome` | visitors of the landing page | none |
| `/static/*` | every public page above (styles, scripts, fonts, logo) | none, no user data |
| `/health` | the deploy workflow's check | counts only |

The TikTok login callback (`https://vetto.world/auth/tiktok/callback` in TikTok's developer portal) needs no bypass: it returns to a team member's browser, which already passed Access. The same holds for the Instagram callback (`/auth/instagram/callback`, system/INSTAGRAM.md): no new public path. Meta never calls the app; it only sends the person's browser back.

Both environments are set up (28 Oct 2026), all in the account's Zero Trust, Access. Each application covers the vetto.world host and the workers.dev one:
- applications `vetto-engine-staging` and `vetto-engine`: the whole host, login with One-time PIN only, 24 hour session, policy `vetto-team`;
- applications `vetto-engine-staging public` and `vetto-engine public`: the 11 paths above (12 with `/go/*`, added 3 Nov 2026, and 13 with `/api/v1/*`, added 25 Nov 2026: each to add by hand in Zero Trust), policy `vetto-bypass` (everyone). The more specific path wins over the whole host;
- policy `vetto-team`: the five team emails, for both environments. Add or remove a person here.

Check after a change: `/` must redirect to `flumeai.cloudflareaccess.com`, and `curl -X POST .../api/radar` must answer `Invalid token` from the engine.

### New people on staging (24 Nov 2026)

Dumitru chose to open staging to anyone with an email, so new people can be invited and tested without editing the policy for each one. Access still asks every visitor for its one-time code; the engine then decides who gets in: only people with an account, an invitation (`/join/<token>`) or a request waiting (`/login?step=ask`). Production keeps `vetto-team`.

In Zero Trust (about two minutes):
1. Access → Policies → Add a policy: name `vetto-anyone-with-email`, action Allow, include the selector **Everyone**, session 24 hours. With One-time PIN as the only login method, "Everyone" means anyone who can read a code sent to their email.
2. Access → Applications → `vetto-engine-staging` → Policies: add `vetto-anyone-with-email`, remove `vetto-team` from this application only. Do not touch `vetto-engine` (production).
3. Check: open `https://staging.vetto.world` in a private window with an email outside the team. Access sends a code; after it, Vetto shows its sign-in page with "ask for access", not the app.

To close it again, put `vetto-team` back on `vetto-engine-staging` and remove the new policy.

### One login: the engine reads Access's email (stage S2, 3 Nov 2026)

Access adds a signed header, `Cf-Access-Jwt-Assertion`, to every request it lets through. The Worker passes every header on to the container unchanged (`cloudflare/src/engine-fetch.js`, `forwarded()`; a test checks it). The engine (`engine/lib/access.js`) checks the signature against `https://flumeai.cloudflareaccess.com/cdn-cgi/access/certs` (kept an hour), the audience tag, the issuer and the expiry. If the email belongs to a person in `users` who is not disabled, it opens its own session (`via = access`) at once: the Access code is the only login. After "Log out" the header alone does not sign the person in again; the sign-in page offers "Continue as …".

Set the audience tag once per environment. It is the "Application Audience (AUD) Tag" of the whole-host application (Zero Trust → Access → Applications → `vetto-engine-staging` → Overview), not of the `public` one:

```
cd cloudflare
npx wrangler secret put ACCESS_AUD --env staging     # paste the tag of vetto-engine-staging
npx wrangler secret put ACCESS_AUD                   # production, later, with the rest of the rebrand
```

It is not a secret, but each environment has its own value and it is not known in the repository yet; once known it can move to `vars` in `wrangler.jsonc`. Without it the bridge is off and people sign in with an email code. Several tags may be given, separated by commas.

### Sign-in codes by email (Resend, `mail.vetto.world`)

The engine sends the one-time code through Resend's HTTPS API (`engine/lib/mail.js`). `EMAIL_FROM` is a var in `wrangler.jsonc` (`Vetto <login@mail.vetto.world>`); the key is a secret per environment:

```
npx wrangler secret put EMAIL_API_KEY --env staging   # a sending-only Resend key for staging
npx wrangler secret put EMAIL_API_KEY                 # production, later
```

Without `EMAIL_API_KEY` no email goes out: the code is written to the engine's log (Workers logs), and shown on the page only on a copy at `localhost`, never on staging or production. DNS for `mail.vetto.world` (SPF, DKIM, return path, and DMARC on `_dmarc.vetto.world`, starting at `p=none`) comes from the Resend dashboard and goes into Cloudflare DNS.

## Still to do

1. GitHub Actions: each push to `main` deploys staging; production only when Dumitru or Toyesh presses "Run workflow" on `main` (`.github/workflows/deploy.yml`; the repository's plan has no required reviewers); a weekly rebuild keeps yt-dlp current. The workflow runs no tests (25 Nov 2026): run them locally before merging.
2. The cut-over with the Mac's data (`system/cloudflare-handover.sh`, then the import above).
3. Rehearse a database rollback on staging (Litestream restore to a time, then back into the bucket).
