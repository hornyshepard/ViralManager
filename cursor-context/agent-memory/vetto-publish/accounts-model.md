---
name: accounts-model
description: Why accounts are a table of their own (social_accounts) next to the TikTok API connections (tiktok_accounts), and the PR stack #58 → #92 → #93 from 8 Oct 2026
metadata:
  type: project
---

On 8 Oct 2026 Dumitru and Alina started a one-month test on 4 TikTok accounts: FeedMe (exists, connected through the API), Dublura, Meme and Alina (UGC). The 3 new names are provisional. The account is chosen before a piece is made ("Make it", vetto-flow) and stays on the piece. Each account has its own link in bio, with its own `ct`.

**The model I chose:**
- `social_accounts` is the business account: name, platform, handle, `ct`, `daily_target`, plus `defaults` and `plan` (JSON, for vetto-flow).
- `tiktok_accounts` (from #58) stays the API connection. It is linked 0..1 to an account through `tiktok_account_id`.
- `productions.account_id` is the piece's account. `manual_posts.account_id` is the post's account. A linked TikTok video counts on the piece's account.

**Why:** `tiktok_accounts` code treats every connected row as "a token to call with":
- `resolve`, `accounts()`, `account()`;
- a real connect deletes the demo rows;
- Disconnect nulls the tokens.

Putting hand-posted accounts there would need a filter on every path. Accounts must also exist before any connection, survive Disconnect, and can be Instagram.

**The PRs:** #58 → #92 → #93 were merged on 8 Oct 2026 (main `d26a1dc`). On live, `add-test-accounts.js --apply`
ran at 13:59: FeedMe #1 linked to the API, Dublura #2, Meme #3, Alina #4, posts a day 1/2/3/2. vetto-flow's
`/account-plans` (#94, `setDefaults`/`setPlan`, `lib/account-plans.js`) is live too. Posting B came next: [[posting-b]].

**Rules that came out of it:**
- A TikTok video on a hand-posted account goes to `manual_posts` (typed numbers). `link()` would refuse it, because it is not on a connected account.
- The link's @handle wins over the pick. An account with no handle learns it from its first link.
- A snapshot can hold only some numbers, so hints and reports should use `posted.lastKnown()`, not `latest()`.

**How to apply:** build `/go/:code` on `social_accounts.ct` (due 16 Oct). The weekly report goes per account from `account_days` + `posted.recent()`. vetto-flow writes `defaults`/`plan` through setters I add on request.

Related: [[posting-queue-design]]
