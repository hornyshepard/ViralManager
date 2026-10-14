---
name: preview-login-on-db-copy
description: How to log in to a preview that runs on a copy of the live database without using anyone's real password
metadata:
  type: reference
---

The live DB's users (Dumitru id 1 admin, Alina id 2 editor) have their own password hashes, so the shared `APP_PASSWORD` does not work on a copy.

**How to apply:**
- In the copy only: `sqlite3 <scratch>/data/engine.db "UPDATE users SET password_hash = NULL"`.
- Generate a test password (`openssl rand -hex 12 > <scratch>/pw.txt`) and append `APP_PASSWORD=` with it to `<scratch>/preview.env` (a node one-liner, so it is never typed in chat). Never repeat it in replies.
- curl login: `--data-urlencode "password@pw.raw"` where pw.raw has no trailing newline (`tr -d '\n'`), else "Wrong password".
- A shared-password login redirects to `/account`; the session is already set, just open `/`.
- `ENGINE_SESSION_COOKIE=vetto-flow` keeps the live app's login cookie safe.

Related: [[isolated-worktree-limits]]
