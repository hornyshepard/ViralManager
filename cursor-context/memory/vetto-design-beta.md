---
name: vetto-design-beta
description: The Vetto visual identity beta runs as an isolated copy of the Engine (worktree, port 8790, demo mode), separate from the live app on 8787
metadata:
  type: project
---

On 4 Oct 2026 the user asked for a beta test of Vetto's visual identity in a localhost copy that must not interfere with the live Engine.

Setup: git worktree `.claude/worktrees/vetto-design` on branch `vetto-design-beta` (from main 36272d1). It runs on port 8790 (launch config `vetto-beta` in `.claude/launch.json`) with its own `engine/.env` (separate password, no API keys, so TikTok and Claude are in demo mode) and its own `engine/data/` (a read-only snapshot of the live DB, radar frames and knowledge base; TikTok tokens removed). The live app stays on 8787 with `engine/data/` untouched.

The beta uses its own session cookie (ENGINE_SESSION_COOKIE=vetto_beta_session), because cookies are per host, not per port: with the same name the two apps logged each other out. It also has /design (design system page) and /welcome (landing).

On 5 Oct 2026 the beta was committed (79acf34) and main was merged in (8143e84, up to PR #23): Content units is a nav section after Radar, with Productions as its tab. Pushed and merged the same night as PR #25 (merge commit 3f9824c, 4 Oct 2026 22:53 UTC): the Vetto UI and rename are now on main. The live app (main checkout, `npm run up`) still runs the old code until someone pulls, runs `npm install` (new dependency @paper-design/shaders) and restarts it.

The theme lives in `engine/public/theme.css` (tokens) and the logo in `engine/public/brand/` (logo.svg or logo.png replaces the mascot).

**Why:** test the new design system against the brand identity without touching the live Engine before the rebrand.
**How to apply:** do Vetto design work only in that worktree. The user merged the rename to main themselves on 5 Oct 2026 (PR #25); see [[vetto-rename-and-monday-pitch]].
