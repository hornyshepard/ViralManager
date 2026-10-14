# Vetto context for Cursor (snapshot, 12 Oct 2026, ~18:00)

This folder is a copy of everything Claude Code knew about the project. Nothing here is private to the code; **do not commit it** (it holds the chat transcripts). Refresh it any time: `bash cursor-context/refresh.sh`.

## Reading order (do this at the start of a new Cursor chat)
1. `../AGENTS.md` and `../.cursor/rules/vetto.mdc`: layout, hard rules, how generation works.
2. `board/REGULI.md`: the team rules (language, money, worktrees, content = precedents not rules).
3. `board/DECIZII.md`: every decision by Dumitru and Alina, newest first. **This is the file that matters most.**
4. `board/STARE.md`: state of the platform (long; section 0 and 5-5f are the useful ones).
5. `memory/MEMORY.md`: index of 46 notes. Newest: `team-sync-2026-10-12`, `account-roles-and-audiences-2026-10-12`, `content-method-slipbox`, `ig-craft-reel-frank-window`, `character-sheets-syntx-prompts`, `persona-realistic-twin`, `video-character-swap-test`, `marino-review-2026-10-08`, `generation-provider-cloudflare`.
6. `board/vetto-<agent>.md` and `agents/vetto-<agent>.md`: what each of the 9 domain agents did and what it asked others for. In Cursor there are no sub-agents: open a chat and say "Act as vetto-production, read agents/vetto-production.md and board/vetto-production.md" to get the same focus.
7. `PRS.md`, `GIT-LOG.md`, `WORKTREES.md`: what is merged, what is open, where unmerged work sits.
8. `transcripts/`: the full chats (user and Claude text, tool output removed). Search them with `grep -ril "<word>" cursor-context/transcripts`. Biggest and most useful for 7-12 Oct: `2026-10-08-f886d8c2` (strategy and Option B UI), `2026-10-08-de2ced22`, `2026-10-08-87127b09`, `2026-10-11-54b47340` (characters, swaps), `2026-10-11-a7a72f7f` (content method), `2026-10-12-9f6ac9ef` (team sync, account roles, guide).

## Timeline, 7-12 Oct
- **7 Oct:** Phase 0 and wave 1 live (#66-#82): phone menu, Home with the content flow, `/downloads`, `/to-post`, loudness fix (-14.8 LUFS), no pink in "Light" AI photos, `lib/claude.js` split into `lib/prompts/<domain>.js` with snapshots, isolated tests.
- **8 Oct:** meeting with Marino (head creative): originality over copy, creative strategist context, generic UI. Option B UI (#100-#110), audience context (#111-#112), remixes (#113), "Everyone's doing it" check (#115). Official target: **1,500 downloads by 31 Oct** (not vouchers). Four TikTok accounts test. #106 (meme batch) on hold, #114 (Mono theme) open and not to be merged.
- **11 Oct:** characters named **Fred May** (PS2) and **Frank Mey** (realistic), 178 cm both, sheets approved ("da, toate"); PRs #116-#119 live (sheets, `/characters`, "Put our character in"). Genjustsu declined (it hides real people to bypass the Seedance filter); replaced by the "real background" step (#120). #121 (3 remixes at every save), #122 (swaps with cuts), #123 (characters screens), #124 (content method, `method/`, merged on GitHub at 23:04, **not yet in your local main**).
- **12 Oct:** team sync (4 accounts weak; AI-only content judged a failure; blockers: 2 phone numbers, budget, 1Password, TikTok MCP, hosting). Account roles and audiences (Fred/Frank = TOFU, FMPT2, Hongry Royalty). Method PRs #125, #126, #127 open. Shop mock `shop/`, decks `pitch-update/`, `pitch-concept/`. 16 paid method tests wait for funds (top-up 13 Oct); first is test 08.

## State to know before touching anything
- Live app = main checkout on Dumitru's Mac under `npm run up` (port 8787, ngrok). Local `main` is 2 commits behind `origin/main` (#124). `git pull --ff-only` only when no production is running; `vetto-ops` did this with a backup first.
- Open PRs: #125, #126, #127 (method), #114 (do not merge), #106 (on hold), #41 (stock clips, needs a rebase).
- Waiting for a yes from Dumitru: redo the GTA test with Fred (~$2.37), testul cu fundal real (~$0.50), plafon separat pentru personaje, regula pentru video-urile altor creatori, archive-old-saves `--dry-run` then `--apply`.
- Security to do: rotate the Cloudflare token (`system/DEPLOY.md` step 1), set `ENGINE_SECRET_KEY`, Alina's own password, off-laptop backup.

## Cloudflare in Cursor, short
Nothing to install: scripts and Hypit read `engine/.env`. In a Cursor terminal opened in the main checkout: `hypit` is already on PATH (`/opt/homebrew/bin`). Start the worker with the token in its environment (`production/hypit/README.md`, "worker's environment"). Worktrees have no `.env`: copy it only by hand, never into git. Skills for the models and the swap route are in `../.cursor/skills/`.
