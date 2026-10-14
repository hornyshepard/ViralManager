---
name: release-checks
description: How to back up, check idle, restart and verify the live Vetto app safely, trial-merge the last PR before merging, run data scripts inside an approval's scope (batches #66-#82, 7 Oct 2026)
metadata:
  type: project
---

What worked for a merge batch and one restart (7 Oct 2026, PRs #66-#70, no incident):

- **Backup:** `sqlite3 engine.db ".backup 'backups/engine-before-<x>.db'"`. The copy is in WAL mode, so `sqlite3 -readonly` on it fails with "unable to open database file". Verify with `sqlite3 "file:<copy>?immutable=1" "PRAGMA integrity_check"`.
- **Is anything running:** DB alone is not enough (the batch queue, chat streams and picture jobs live partly in memory). Check all of these:
  - productions `status IN ('running','writing')`, `script_status='pending'`, non-empty `queue_note` (a draft in the batch queue);
  - `picture_jobs` with `queued`/`running`;
  - radar_items `analysis_status IN ('pending','waiting')`, `chat_status`/`parts_status`/`adapt_status` = `'pending'`;
  - mtime of `engine.db-wal` (last write);
  - `lsof -a -p <server pid> -iTCP` (outgoing calls, open clients) and child processes of server.js (ffmpeg, Hypit).
- **Restart:** kill only the `node server.js` child of `scripts/up.js`. up.js waits min(30, 2^attempt) s before respawning; after many restarts it is ~30 s.
- **Live log:** up.js prints to a separate terminal (ttys007 on 7 Oct), not to the Claude terminal panel, so I cannot read it. Workaround: before the restart, start the new main on my port (8870-8879) against a scratch copy of the DB, with empty keys, and read that log. It also creates any new tables on the copy first.
- **Route check:** logged out, an unknown path returns 404, a real one returns 302 to /login. So a 302 proves the route exists.
- **Sequential merges:** after each `gh pr merge`, GitHub shows the next PR as `UNKNOWN` for ~5 s; poll until `MERGEABLE CLEAN` before merging it. Delete the head with `git push origin --delete <branch>` (not `--delete-branch`, which touches local branches held by worktrees).
- **Data scripts: stay inside the approved list.** `scripts/relevel.js` without ids takes every finished production; on 7 Oct its dry run listed 8 files, one (#10) outside the approved 7. Run the dry run first, compare with what was approved, then `--apply <ids>` and ask about the rest. Scripts that import `lib/db.js` also run its migrations and tidy functions.
- **Shell is zsh:** a glob with no match (e.g. `rm -f <scratch>/data/engine.db*` in a new folder) errors and aborts the whole `&&` chain. Skip the glob or quote it.
- **Users have their own passwords**, so the shared `APP_PASSWORD` does not log in on a DB copy. Do not push further; the 302/404 check is enough.

- **Trial-merge the last PR of a batch onto the new main before merging it.** On 7 Oct (#82 after #77-#81) GitHub said `MERGEABLE CLEAN`, yet the combination failed 3 tests and had a real bug (two PRs wrote the same UI slot, a nested form). In a scratch worktree: `git worktree add --detach <scratch>/wt origin/main`, `git switch -c trial`, `git merge --no-ff origin/<branch>`, `npm test`. Do it for every PR whose body says it waits for or fills a slot of another PR in the same batch. Then `git switch --detach origin/main` and delete the trial branch.
- **Waiting for a push:** a Bash background job dies at 10 min; use `Monitor` (up to 30 min, re-arm) with a poll script that prints only on change. In zsh use `print -r -- "$J" | jq`, not `echo "$J"` (echo expands `\n` inside JSON and breaks jq).
- **Plain `npm test` works** since #77 (393 tests, 40 s), no `ENGINE_HYPIT_DIR` needed; run it from a worktree, with `npm ci --prefix engine` there.

- **Restart timing, 7 Oct 21:08:** `kill -TERM` on the server.js child of up.js (pid under `pgrep -P <up.js pid> -f server.js`); back and answering /login in 31 s. A page-render check on a copy needs a login, so use a fresh scratch DB with a test `APP_PASSWORD` and `ENGINE_HOST=127.0.0.1` (the DB copy holds real password hashes and the default host listens on Wi-Fi too); seed pieces with `lib/statics.js create` and `lib/carousel.js create` (no paid call). After a PR's author rebases and fixes, re-run the trial merge: only then merge.

**Why:** "0 lost work at restart" and "data first" are my core measures; these are the checks that actually cover the in-memory work.
**How to apply:** run this list before every live restart until a real "busy" endpoint and `npm run restart` exist (board item 5). Then replace this with that endpoint.
