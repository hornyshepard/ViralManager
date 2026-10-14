---
name: preview-login
description: How to see a vetto-design preview as Dumitru (admin) and as Alina (editor) without anyone's real password
metadata:
  type: reference
---

The preview runs on a scratch copy of the DB, with its own `data/.session-secret`, created on the first start. A session cookie is `base64url(JSON {uid, via, sv, exp}) + "." + HMAC-SHA256(secret, body)`, under the name in `ENGINE_SESSION_COOKIE` (mine: `vetto-design`).
- Dumitru: uid 1, admin, has his own password → `via: "own"`, `sv` = his `session_version` (2 on 6 Oct 2026; check `SELECT id,role,session_version,password_hash IS NOT NULL FROM users`).
- Alina: uid 2, editor, no own password → `via: "shared"`, `sv: 0`. This needs `APP_PASSWORD` set in the preview env (any random test value).
- A small script in scratch (`cookie.mjs`) signs it. Set it in the tab with `document.cookie = 'vetto-design=…; path=/'`. A JS cookie without HttpOnly works, because the server only reads it.

It never touches the live DB or real passwords. Only the scratch copy accepts these cookies.

Related: [[isolated-worktree-limits]].
