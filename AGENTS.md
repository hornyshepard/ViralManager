# Vetto: guide for coding agents

Vetto is a taste suite for any brand: with skills and agents ordered into one system, it helps one person do the job of a social media manager, a GTM engineer and a brand manager. The person approves every stage, and Vetto spends, posts and launches nothing on its own. FeedMe, the first brand, is still live in it as one brand among others.

## Read this first
0. `VETTO.md`: the charter of the product (what Vetto is, its principles, stages, formats, what is frozen and what is still open). Every agent follows it; it wins over older notes. Changes to it go through a PR, approved by Dumitru.
1. `.claude/board/REGULI.md`: the team rules. `.claude/board/DECIZII.md`: every decision by Dumitru and Alina, dated. `.claude/board/STARE.md`: state of the platform. These live on the main checkout only (not in git); the team memory is in `~/.claude/projects/-Users-dumitrubabara-Downloads-ViralManager/memory/`.
2. The old snapshot of that history (`cursor-context/`: decisions, state, chat transcripts, PRs, memory, agent boards) was removed from `main` in Nov 2026. It is under the git tag `feedme-legacy-2026-11`.
3. The hard rules (in full in `VETTO.md` §12-13):
   - **Secrets:** never in a file in the repository. The live app's are Cloudflare secrets per environment; the Mac's are in `engine/.env` of the main checkout (see below).
   - **Money:** before every paid call, show the cost estimate and wait for a person's yes; above a brand's cap, always ask.
   - **Main:** a change reaches it only through a PR, one merge at a time, with tests passed. Never `push --force` to `main`, never delete data, never rotate keys or change passwords: only Dumitru does that, agents prepare the steps.
   - **Language:** English in code and the interface; Romanian only when talking to the team.
4. Before any UI change: `PRODUCT.md` (users, purpose, constraints) and `DESIGN.md` (the visual system; values live in `engine/public/theme.css`). `npm test` has a design detector: new CSS that leaves the system (a hand-typed colour, shadow, size, space…) fails it, with the token to use instead (`DESIGN.md`, "How the system is guarded").

## Layout
- `engine/`: the web app (Node 24+, Express, SQLite). Tests: `npm test --prefix engine`. It runs on Cloudflare, not on the Mac (see "Where the app runs").
- `cloudflare/` and `Dockerfile`: the engine on Cloudflare, one Container behind a Worker, data on R2. `system/CLOUDFLARE.md` tells how it is built, deployed and paid.
- `production/hypit/`: Hypit, the video production engine, with the Cloudflare Provider. `hypit.runtime.json` binds models to the Cloudflare endpoint.
- `system/`: specs (CLOUDFLARE, DEPLOY, content brain, brand brain) and the two characters, Fred May (PS2 style) and Frank Mey (realistic), in `system/characters/`.
- Skills for this repo: `.agents/skills/`. Two entries: `ad-ladder` for ideas (step 4) and `vetto-studio` for production (step 5); the rest are tools they call. Skills folded into them are in `.agents/skills-archive/2026-12-03/`.

## Where the app runs
- Since 28 Oct 2026 the live app is `https://vetto.world` (production). `https://staging.vetto.world` is the test copy, with its own data. Both are behind Cloudflare Access: the team signs in with an email code. `/welcome` (the landing page) and the paths for Shortcuts, Replicate and drop pages stay public (`system/CLOUDFLARE.md`, "Cloudflare Access").
- A change gets there only through a PR into `main`. A merge into `main` deploys staging by itself, after the tests (`.github/workflows/deploy.yml`). Production gets it only when Dumitru or Toyesh presses "Run workflow" on Deploy, after staging works.
- Do not start the engine on the Mac as the live app (`npm run up`, port 8787, ngrok). Its database is not the live one any more, and what it writes is lost. To try a change, run the engine on your own port with a copy of the data, or use staging.
- The live app's secrets are Cloudflare secrets per environment (`npx wrangler secret put <NAME> --env staging`), never a file in the repository. `engine/.env` on the Mac is only for the local scripts and Hypit below.

## Image and video generation (Cloudflare Workers AI)
- Keys `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` live in `engine/.env` of the MAIN checkout only (git-ignored). Worktrees under `.claude/worktrees/` do not have it.
- Partner models run at `POST https://api.cloudflare.com/client/v4/accounts/{id}/ai/run/<model>`, paid from prepaid credits:
  - images: `google/nano-banana-pro`;
  - video: `bytedance/seedance-2.0-mini` (0.09 USD/s at 720p, 4-12 s) and `bytedance/seedance-2.0`;
  - voice: `inworld/tts-2`, `elevenlabs/eleven-v3`.
- Two ways in: (a) Hypit builds (`production/hypit`, `hypit` CLI at `/opt/homebrew/bin/hypit`; the Hypit worker needs `CLOUDFLARE_API_TOKEN` in ITS environment); (b) small Python/Node scripts that read `engine/.env`, e.g. `.agents/skills/character-swap/scripts/swap_frame.py`.
- Character swap on a video with a real person (15 Oct 2026): Kling V3 Omni (`kwaivgi/kling-v3-omni-video`) on Replicate, key `REPLICATE_API_KEY` in `engine/.env`, about 0.17 USD/s. The engine uses it by default (`lib/character-swap.js`, route `kling`); Pruna (`animate`, `replace`) stays as a choice but gave poor results (swap 2, 15 Oct: wrong framing, moves lost).
- Known limit: Seedance refuses input video or images that show a real person. Do not try to get around that filter.
- The engine passes clips to Seedance and Replicate through its public address (`PUBLIC_BASE_URL`: `https://vetto.world`, or `https://staging.vetto.world` on staging), under `/swap-tmp/`.
- Always show the cost estimate and wait for a yes before a paid call.
- The Cloudflare token was exposed once (`system/DEPLOY.md` step 1); the Mac moved to a new one on 28 Oct 2026. When a token changes: on the Mac, update `engine/.env` and restart the Hypit worker; on Cloudflare, `npx wrangler secret put CLOUDFLARE_API_TOKEN` for each environment.

## Style
Match the surrounding code. English in code and UI; Romanian only when talking to the team.
