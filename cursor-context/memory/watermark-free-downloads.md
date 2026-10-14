---
name: watermark-free-downloads
description: "TikTok/Instagram download without watermark (PR #33, 5 Oct 2026); how it works and what is still open"
metadata:
  node_type: memory
  type: project
  originSessionId: 72ea6dbb-74ae-401f-abb8-61529ccb49fe
  modified: 2026-10-04T23:48:57.935Z
---

On 5 Oct 2026 the user asked for a free TikTok and Instagram watermark remover in the platform, to edit Radar videos freely. Built as PR #33 (branch `clean-download`, worktree `.claude/worktrees/clean-download`): a "Download without watermark" button on each Radar save and Content unit, the Radar → Download tab for any link, and `POST /api/clean` for an iOS Shortcut.

It removes nothing from the pixels. TikTok serves a clean copy next to the watermarked one, and yt-dlp marks the watermarked one. Instagram files have no watermark. Files go in `data/clean/`.

The user knows that another creator's footage is theirs (the page says so). They chose to keep a copy on request. Before this, the app's rule was "never keep another creator's media".

**Why:** a new chat may be asked about it, or asked why a Radar video "still has" a watermark.
**Live:** merged on 5 Oct 2026 (2485927), and the live app was restarted at 01:52 with the new code. The restart killed only `server.js`; `npm run up` started it again, and the tunnel stayed up. Backup taken before: `engine/data/backups/engine-before-clean-download-2026-10-05.db`.

**How to apply:** to restart the live app after a merge, check first that no job is running. Then run `git pull` in the main checkout and `kill -TERM` the `server.js` child of `scripts/up.js`; it comes back in about 1 s (see [[platform-state-2026-10-04]]). If TikTok gives only the watermarked copy, the page says so: do not fall back to it. Related: [[content-unit-flow-priority]], [[songs-picked-per-video]] (the "Sound only" file can feed the Song card).
