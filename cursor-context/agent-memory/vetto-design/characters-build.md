---
name: characters-build
description: PR #123 (12 Oct 2026) - the character screens built after my mockups; where the view lives, the shared components, the deliberate gaps vs the mockups, and how I previewed paid states safely
metadata:
  type: project
---

PR #123 (open, no merge) builds the 11 Oct mockups into the app on top of vetto-production's #116-#120.
- **Split:** `routes/characters-view.js` (mine) draws every page; `routes/characters.js` (vetto-production) keeps handlers, guards, money and re-exports `swapPanel`. Same pattern as `patterns-view.js`.
- **Shared components I own now:** `face(id,{size})`, `castChip(member,{remove})`, `lookShort/lookLong`, `BRAND_TABS`, `page(…,{focus})` (phone focus mode: × · title, no tab bar) in `lib/html.js`; `.face .cast .frame .opts .thread .turn .bubble .compare .playbar` in style.css; `public/fx/compare.js` (videos in time, one sound via `data-voice`, survives swap.js through `VettoSwap.prepare`); `data-wait`/`data-fill` in app.js; `/characters/:id/face` + `?w=` thumbs under `data/thumbs`.
- **Gaps on purpose (said in the PR):** no Approve buttons (approval lives in the sheet), the confirm tick stays (guard), no account choice in the flow, real QA names (no face check), refusal alt = only Pruna-instead-of-Seedance, cast chip only on the piece shot list (Ideas plan tab is vetto-flow's) and without ×, Try again = new swap (not for uploads).
- **After #122 (merged into #123 as `d6a5507`):** `estimateOf` gives `pieces/cuts/joined/notes` and `prompt_chars/prompt_for/prompt_warning`; `promptLine(est)` (exported) draws the length, out loud past 2,000; parts are a plan line + cost-tip notes; `swap.anchorsOf(s)` gives one first frame per part (`?piece=k` files, redo with `piece`).
- **Class clashes found:** `.hero` (Home) and `.made`/`.drop`/`.row` exist in style.css; grep before naming page classes.

**Why:** Dumitru 11 Oct: "pune-le pe astea live" incl. the character screens; HQ merges.

**How to apply:** review vetto-production/vetto-flow follow-ups against these contracts; if a "remove from cast" action or a remake route appears, wire the × and the refusal alt. Previewing paid states: a second server with placeholder Cloudflare values plus a `--import guard.mjs` that blocks every non-local request (scratch `vetto-design-chars/`), never click. Boot of any server marks `preparing/running` swaps as interrupted: re-seed after starting. Two servers starting at once lock SQLite: start one, then the other. Related: [[characters-2026-10-11]], [[option-b-build]], [[mockup-tooling]].
