---
name: preview-safety-live-copy
description: Before a preview on a copy of the live Vetto DB, switch the copy's TikTok account to demo; the live DB holds a real FeedMe account with a token in clear
metadata:
  type: feedback
---

A copy of the live `engine.db` carries the real FeedMe TikTok account (mode `real`, token not sealed while `ENGINE_SECRET_KEY` is unset, seen 6 Oct 2026). A preview on that copy would call the real TikTok API (link checks, metrics pulls, even draft uploads).

**Why:** the rule is "no live data, nothing sent" for agent previews; empty `TIKTOK_CLIENT_KEY` does not stop calls that use a stored token.

**How to apply:** right after `.backup` into the scratchpad, run on the COPY only:
`UPDATE tiktok_accounts SET mode='demo', access_token='demo', refresh_token='demo', open_id='demo-open-id', display_name='Demo account', expires_at=9999999999, refresh_expires_at=9999999999`.
Start the preview with `createApp().listen(port)` from a small script (no `scheduler.start()`), not `node server.js`. Copy only the upload files of the pieces you need into `<scratch>/data/uploads` for previews. Log in as Alina (uid 2) with `APP_PASSWORD` from the scratch `preview.env`; Dumitru has his own password, so the shared one is refused for him.

Related: [[worktree-isolation-board]]
