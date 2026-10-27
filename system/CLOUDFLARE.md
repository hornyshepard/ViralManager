# Vetto on Cloudflare

The engine runs on Cloudflare, not on the Mac. This file tells how it is built, how to deploy it and what it costs. It replaces the Ubuntu and Caddy plan in `DEPLOY.md` (that file stays for the env var table and the data list).

## How it is built

| Part | What it is |
|---|---|
| `Dockerfile` (repository root) | One image: the engine, Hypit 0.2.17 with its render browser, ffmpeg, Google Chrome, yt-dlp, whisper-cli with the small model, heif-convert, zip, git, sqlite3. Linux, amd64. |
| `cloudflare/container/start.sh` | The container's first process. It writes `production/hypit/hypit.runtime.json` for the account, selects it, then runs `engine/scripts/up.js`. |
| `cloudflare/src/index.js` | The Worker. Every request goes to one Container (`VettoEngine`). The Worker sets `X-Forwarded-For` and `X-Forwarded-Proto` itself; the engine trusts one hop (`ENGINE_TRUST_PROXY=1`). |
| `cloudflare/wrangler.jsonc` | The config. The top level is production (`vetto-engine`); `--env staging` is the test copy (`vetto-engine-staging`). |
| `engine/lib/health.js`, `GET /health` | Tells the Worker if work is running: background jobs, productions, character swaps, child processes. |

Addresses (free workers.dev subdomain until `vetto.world` is registered):
- staging: `https://vetto-engine-staging.jetskibay.workers.dev`
- production: `https://vetto-engine.jetskibay.workers.dev`

### Sleep

The container sleeps after 30 minutes without requests, but only when `/health` says `busy: false`. A sleeping container costs nothing. A cron wakes it every 6 hours (minute 17), so the engine's own scheduler runs: TikTok metrics, the knowledge base, Monday tensions.

### The disk is not kept

The container's disk is wiped on every restart, sleep and deploy. Until the database moves to D1 and the files move to R2, `/data` (the database, uploads, Radar packs) and Hypit's results are lost each time. That is acceptable on staging in demo mode only. Production must not take real data before D1 and R2 are in.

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

## Secrets

Secrets are set per environment, never written in a file of the repository. Each command asks for the value:

```sh
npx wrangler secret put APP_PASSWORD --env staging
```

The engine reads every plain value of the Worker (vars and secrets) as an environment variable.

A running container keeps the values it started with. A new secret reaches the engine the next time the container starts: after it sleeps (30 idle minutes), at a deploy that changes the image, or when the Worker restarts it because its values changed (`cloudflare/src/index.js`, the fingerprint check). Check the login page after a password change: it says "Nobody can log in yet" while the engine has no `APP_PASSWORD`.

| Name | Staging | Production | What it is |
|---|---|---|---|
| `SESSION_SECRET` | yes | yes | Signs the login cookie. Random, 32 bytes. |
| `ENGINE_SECRET_KEY` | yes | yes, the Mac's own | Encrypts the TikTok tokens in the database. Production must use the Mac's key, or the copied tokens cannot be read. |
| `APP_PASSWORD` | yes | until each person has their own | The team's shared password. |
| `ANTHROPIC_API_KEY` | own staging key | own production key | Claude. Without it, demo mode. |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | later | yes | Paid images and videos through Hypit. |
| `REPLICATE_API_KEY` | later | yes | Character swap (Kling). |
| `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | never | yes | Staging must never post to TikTok. |

## Cost

Containers are paid on Workers Paid. The account's monthly allowance is shared with the other projects on it: 25 GiB-hours of memory, 375 vCPU-minutes, 200 GB-hours of disk. Above that:
- memory: 0.0000025 USD per GiB-second, for the time the container is awake;
- CPU: 0.000020 USD per vCPU-second, only when it works;
- disk: 0.00000007 USD per GB-second.

One `standard-2` (1 vCPU, 6 GiB, 12 GB) costs about 0.06 USD per hour awake, plus up to 0.07 USD per hour of full CPU. Staging awake 2 hours a day: about 4 USD a month. Production awake 12 hours a day: about 20 to 30 USD a month. Paid models (Seedance, Kling, Claude) are billed apart, as before.

Source: https://developers.cloudflare.com/containers/pricing/

## Still to do

1. Cloudflare Access in front of both addresses (one-time email codes), with the TikTok callback and the Seedance clip paths left public.
2. Files to R2 and the database to D1. The container reaches them through the Worker's outbound handlers (`http://vetto.d1/`, `http://vetto.r2/`), so it needs no S3 keys.
3. GitHub Actions: each push to `main` deploys staging; production waits for an approval; a weekly rebuild keeps yt-dlp current.
4. The cut-over with the Mac's data (`system/cloudflare-handover.sh`).
