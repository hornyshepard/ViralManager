# Vetto (FeedMe Engine): guide for coding agents

Vetto builds the digital persona of a brand and turns it into organic and paid content. This month it is judged on one proof with FeedMe: **1,500 downloads by 31 Oct 2026**.

## Read this first
1. `cursor-context/README.md`: reading order of the full history (decisions, state, 30 chat transcripts, PRs, memory, agent boards).
2. `cursor-context/board/REGULI.md`: the team rules. `cursor-context/board/DECIZII.md`: every decision by Dumitru and Alina, dated. `cursor-context/board/STARE.md`: state of the platform.
3. `.cursor/rules/vetto.mdc`: the hard rules (secrets, money, main, language).
4. Before any UI change: `PRODUCT.md` (users, purpose, constraints) and `DESIGN.md` (the visual system; values live in `engine/public/theme.css`). `npm test` has a design detector: new CSS that leaves the system (a hand-typed colour, shadow, size, space…) fails it, with the token to use instead (`DESIGN.md`, "How the system is guarded").

`cursor-context/` is a snapshot. The live originals are `.claude/board/` and `~/.claude/projects/-Users-dumitrubabara-Downloads-ViralManager/memory/`. Refresh with `bash cursor-context/refresh.sh`.

## Layout
- `engine/`: the web app (Node 24+, Express, SQLite). `npm run up` starts it with the ngrok tunnel on port 8787 (that is the LIVE app). Tests: `npm test --prefix engine`.
- `production/hypit/`: Hypit, the video production engine, with the Cloudflare Provider. `hypit.runtime.json` binds models to the Cloudflare endpoint.
- `creative/persona/`: the two characters, Fred May (PS2 style) and Frank Mey (realistic), with sheets and the scripts used to generate and swap them.
- `system/`: specs (APP-SPEC, INTEGRATION-PLAN, DEPLOY, brand brain, characters).
- `pitch*/`, `shop/`: decks and the merch shop mock.
- Skills for this repo: `.cursor/skills/` (hypit, character-swap, feedme-creative, feedme-video-production).

## Image and video generation (Cloudflare Workers AI)
- Keys `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` live in `engine/.env` of the MAIN checkout only (git-ignored). Worktrees under `.claude/worktrees/` do not have it.
- Partner models run at `POST https://api.cloudflare.com/client/v4/accounts/{id}/ai/run/<model>`, paid from prepaid credits:
  - images: `google/nano-banana-pro`;
  - video: `bytedance/seedance-2.0-mini` (0.09 USD/s at 720p, 4-12 s) and `bytedance/seedance-2.0`;
  - voice: `inworld/tts-2`, `elevenlabs/eleven-v3`.
- Two ways in: (a) Hypit builds (`production/hypit`, `hypit` CLI at `/opt/homebrew/bin/hypit`; the Hypit worker needs `CLOUDFLARE_API_TOKEN` in ITS environment); (b) small Python/Node scripts that read `engine/.env`, e.g. `creative/persona/swap-frame.py`, `creative/persona/gen-real.mjs`.
- Character swap on a video with a real person (15 Oct 2026): Kling V3 Omni (`kwaivgi/kling-v3-omni-video`) on Replicate, key `REPLICATE_API_KEY` in `engine/.env`, about 0.17 USD/s. The engine uses it by default (`lib/character-swap.js`, route `kling`); Pruna (`animate`, `replace`) stays as a choice but gave poor results (swap 2, 15 Oct: wrong framing, moves lost).
- Known limit: Seedance refuses input video or images that show a real person. Do not try to get around that filter.
- The engine passes clips to Seedance through its public address (`PUBLIC_BASE_URL`, the ngrok tunnel), so the live app must be up for those calls.
- Always show the cost estimate and wait for a yes before a paid call.
- The Cloudflare token was exposed once and is due for rotation (`system/DEPLOY.md` step 1). If it is rotated, update `engine/.env` and restart the Hypit worker.

## Style
Match the surrounding code. English in code and UI; Romanian only when talking to the team.
