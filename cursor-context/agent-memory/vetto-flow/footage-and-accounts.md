---
name: footage-and-accounts
description: How Alina's raw footage enters Vetto (#91, merged) and how the account at "Make it" sits on vetto-publish's social_accounts (#94); 8 Oct 2026
metadata:
  type: project
---

**Footage (#91, merged into main 8 Oct 2026, not live yet):** `/footage` + `POST /api/footage` (Bearer token, multipart, any field name). Free: no save, no Claude, `requireUser` only. Clips kept whole (`footage` table, `foot-*` files + poster), status new → used (piece via `production.createUpload`/`runUpload`, from a hard link) or aside. Home: one "Footage" line per sender in Needs attention; Next for admin. Router mounted inside `routes/radar.js` so `server.js` stays untouched (#89/#90 edit its `app.use` lines).

**Accounts (#94, live since 8 Oct 13:59, with #95; the 4 accounts FeedMe #1, Dublura #2, Meme #3, Alina #4 exist on live):** the account model is vetto-publish's `social_accounts` (#92): `productions.account_id` via `social.setPiece`, `daily_target` = the pace ("How often" on the plan card writes it), JSON columns `plan` and `defaults` written with `social.setPlan/setDefaults` (I added those, HQ asked). `tiktok_accounts` is only the API connection: never treat its rows as accounts. `posted.postedTodayBy()` gives posts today per account.

**Why:** PLAN-CONTURI (4-account test); Dumitru 8 Oct "da la toate trei, contul se alege înainte". Upload path calls Claude (~$0.05, ~21 s) and cuts to 15 s, so it could not be the free drop.

**Facts found:** Alina (id 2) has no own password on live (shared works). Node's default `requestTimeout` is 5 min (big phone uploads). "Drops" is merch (routes/drops.js). The preview's "Make a piece" fails at render ("file argument … null") when `ENGINE_HYPIT_BIN` points nowhere: same on `/productions/upload`, environment only.

**How to apply:** the length per piece is vetto-production's (`UPLOAD_MAX_SECONDS`); ask. A Make-it form must stay byte-identical when no account exists (chat-material test asserts the markup). Name the chosen account in the Make-it message (review B #13).

Related: [[home-flow-decisions]], [[enrichments-2026-10-08]], [[isolated-worktree-limits]]
