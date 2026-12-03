# Lens MCP: decisions

Lens as a standalone MCP: what our audience already sees, in answers an agent can use. Newest decision last.

## Direction
- 2 Dec 2026: Lens is the focus, as an MCP whose answers are small, cite their evidence and are free to read (`lens_*` tools, `engine/lib/lens-api.js`).
- 3 Dec 2026: the first audience is a person who built a social radar of their own that underperforms. We don't know what it does, so we show ours at its best.

## Decided (3 Dec 2026)
- Onboarding first, in the style of boxd.sh: one install line, sign-up in the chat, a first answer the same day. Our own flavour, not a copy.
- Scope: Lens and the parts it needs. More tools come later behind the same install (a tool-set setting, e.g. `VETTO_TOOLS=lens`).
- Platforms: TikTok only for now; more later.
- No spending cap on sign-up: the tool is used internally for now.
- Build and demo on staging; production only after the demo works. (Staging runs #271, production #264.)
- Sign-up is open to any email for now, no list, no cap. Known risk: anyone with the install line can spend our treg money; revisit before sharing it outside.
- The install line sets up every app it finds: Claude Code, Claude Desktop and Cursor (same stdio server, a different config file each).
- Two PRs: (1) the `lens_*` tools, (2) onboarding.
- The radar widens beyond the typed terms, each new paid search shown before it runs:
  (a) the agent proposes watch terms from the brand scan, the user edits them;
  (b) new terms from the hashtags of the rising videos already found;
  (c) following the creators whose videos beat their follower count.
  (d) competitor ads: later.
- Demo date dropped: build it properly, not to a date. Following accounts (c): the top 5 creators by score after each scan, user adds or removes.
  Hashtag terms (b): proposed for the user's approval, never added by themselves. Install line at `/api/v1/mcp/install.sh`. Name "Lens" kept for now.
- Every suggestion Vetto makes (terms, accounts, anything) is built from Vetto's own data, names that source, and is checked by a Vetto tool
  (e.g. one test search with its plays and score) before the user sees it. Claude may phrase and rank; it never invents a suggestion without a source.

## Built: onboarding (PR 2, 3 Dec 2026)
- `curl -fsSL <vetto>/api/v1/mcp/install.sh | sh`: the server in `~/.vetto`; Claude Code (with the skill), Claude Desktop and Cursor set up with `VETTO_TOOLS=lens`. The engine fills in its own address, so the line from staging sets up staging.
- Sign-up in the chat: `vetto_signup {email}` → a 6-digit code (the sign-in page's limits: 3 per email in 15 min, 10 per address an hour); `vetto_verify {email, code, brand_name?, website?, accounts?}` → the account and a key for each of the person's brands, kept by the server, never shown.
- An existing key is kept (a Shortcut or another chat goes on working); a missing one is made. Someone new who names no brand gets one named after their email's domain. A disabled account gets the wrong-code answer.
- The Lens tool set: `lens_*`, sign-up, `vetto_brands`, the brand questions and `vetto_create_brand`, `vetto_scan_start`, `vetto_scan`.

## Built (3 Dec 2026, PR 3: the radar widened, MCP 0.6.0)
- Three tools: `lens_suggest` (free), `lens_watch` (owner or editor, writes the kit), `lens_scan_now` (without `confirm` only the plan and
  its cost; with `confirm: true` it runs, the owner only, like the paid brand scan, under the spend guard and the key's own cap).
- Sources of a suggested term, each with kind, detail, count and evidence: `trend_hashtag` (a tag on at least 2 rising videos; rising = score
  at least 1), `scan_social` (a tag on at least 2 of the brand's own posts in its latest scan), `scan_seo` (a sitemap section of at least
  5 pages: the scan keeps no keyword list, so the sitemap is its SEO data), `tension` (a label of the latest run, with its saves),
  `kit_territory` (with the saves filed under it), `kit_segment` (only when 60 characters or less). Noise tags (fyp, viral…) and site
  plumbing (blog, about…) are left out.
- The check every term gets, free: the rising videos that carry it as a tag or say its words in the caption, with their plays. Terms are
  ranked by that check, then by source (rising hashtags first). A term no rising video carries yet is still shown, marked `untested`,
  with `lens_scan_now { terms }` as its test search (a search of those terms only, nothing added to the kit). No Claude call in Vetto.
- Accounts: the top 5 creators of the last 30 days by their best score (at least 1), the followed ones left out. Followed accounts are
  `content.watch_accounts` in the kit (at most 10 handles; kit-fields version 5). The scan, daily and on demand, reads each one's latest
  videos with `tikhub.x.tiktok-app-v3-fetch-user-post-videos` ($0.001 a call at treg's catalog price, route cap $0.01), kept under the
  term "@handle". Accounts alone are enough for the daily scan to run.
- The estimate is calls × $0.001, with calls × $0.01 as the most it can cost.

## Built: tap-tap onboarding (PR 4, 3 Dec 2026, MCP 0.7.0)
- Decided with Toyesh: sign-up should feel like "tap tap tap done", in the terminal (where a tap is a key) rather than as
  chat turns. The install line ends with it: email (Enter takes git's), the code, a new brand (Enter skips), the brand
  picked with the arrows. `node ~/.vetto/vetto-mcp.mjs signup` runs it again; signing up in the chat stays for apps
  without a terminal.
- The picked brand is the default in the keys file: a tool that names no brand uses it.
- "What can I do" is Vetto's, not Claude's guess: `lens_overview` carries `try`, the questions Vetto has data for, each
  with its count (`lib/lens-api.js` menu). The terminal shows it at the end; the instructions tell Claude to show it.
- The Lens install gets a Lens skill (`skill/lens/SKILL.md`), which names no hidden tool.
- `install.sh | sh -s -- uninstall` removes the server, the skill, the keys and the entries in each app.
