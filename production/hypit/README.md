# FeedMe productions with Hypit

Stage 2 of [system/INTEGRATION-PLAN.md](../../system/INTEGRATION-PLAN.md): videos made from the engine's shot list (`shots.json`) with [Hypit](https://github.com/hypit-ai/hypit), the images and clips generated through Cloudflare Workers AI.

| Path | What it is |
|---|---|
| `packages/provider-cloudflare/` | The Hypit Provider for Cloudflare's partner models: `google/nano-banana-pro` (images) and `bytedance/seedance-2.0` mini, fast and standard (video). Synchronous calls, no retries, "insufficient balance" stops the Build. |
| `hypit.runtime.example.json` | The Runtime Profile. Copy it to `hypit.runtime.json` and put the Cloudflare account id in it (that file stays out of git). |
| `productions/<id>/` | One video made by hand: Brief, Treatment, Progress, the shot list, the Source (`authors/`), recipes and Runs. |
| `productions/engine/p<id>/` | The Sources the engine writes for its Productions (`engine/lib/production.js`); not versioned. |
| `assets/` | The BLOB reference sheet and the brand font, copied in locally (not versioned). |

## Set up once

```sh
npm install --global @hypit/hypit          # 0.2.17 was used
cd production/hypit
npm install                                # installs the local Provider package
cp hypit.runtime.example.json hypit.runtime.json   # then set accountId
cp ~/Documents/blob-framework/ref/source-sheet.png assets/blob-sheet.png
cp ../brand/fonts/BarlowCondensed-Bold.ttf ../brand/fonts/OFL.txt assets/fonts/
set -a && . ../../engine/.env && set +a     # the worker needs the Cloudflare key in its environment
hypit runtime up                           # local render browser and media tools
```

The API token is read from the environment variable `CLOUDFLARE_API_TOKEN` (the engine's `.env`). It is never written into a Hypit file.

The Provider runs inside Hypit's worker, so the token must be in the **worker's** environment, not only in the shell that runs `hypit build`. A worker started without it makes every generated build fail with "credential apiToken is unavailable from env:CLOUDFLARE_API_TOKEN", before any paid call. To restart the worker, for example after the Provider changes, check that no build is running, then:

```sh
hypit activity                             # Active Builds must be 0
hypit runtime down
set -a && . ../../engine/.env && set +a
hypit runtime up
```

When the worker is down, the engine's next build starts it with the engine's environment, which has the token.

## Make a video

```sh
set -a && . ../../engine/.env && set +a
hypit check productions/fm-s02-c19/authors/main.svml
hypit plan productions/fm-s02-c19/runs/final.svrun      # what will run, and where
hypit pricing productions/fm-s02-c19/runs/final.svrun   # the rates; Hypit does not add them up
hypit build productions/fm-s02-c19/runs/frames.svrun --follow   # paid: only after the spend is agreed
```
