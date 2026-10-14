---
name: posting-b
description: Posting page of Option B (PRs #99 → #103, 8 Oct 2026): routes, the choices behind tiles, bulk, share sheet, provisional mark, and what is left
metadata:
  type: project
---

On 8 Oct 2026 I built Posting from Option B (Dumitru: "perfect", "implementează modificările"), no merge:
- **#99** `vetto-publish/posting-b`: To post + Posted as tabs, account tiles, Next, rows with one action, bulk.
- **#103** `vetto-publish/posting-numbers`, stacked on #99: Numbers as in B, the day's downloads on the same form,
  `/downloads` inside Posting. Kept up to date with merge commits, never force-pushed.

**Choices and why:**
- `/to-post` stays the canonical address (Home, next.js and the new menu of vetto-design #97 point there); `/posting`
  only redirects. Tabs: `/to-post`, `/to-post/posted`, `/to-post/tonight`.
- The tiles are links (`?account=`); each person's last pick is a row in `social_account_picks`. Selected = white and
  raised, or `--ring-selected` once #96 lands (review B #9: no ink ring).
- No fixed Next bar on a phone (review B #3, #4): only the Next card at the top, so the bulk bar is the one floating bar.
- Bulk "Mark as posted" makes a `manual_posts` row with no link; Posted shows "Add link" (`posted.addLink`: an API
  account's video goes through `link()` and the row goes).
- "Share to TikTok" on touch = Web Share with the file (fetched on pointerdown, because the share sheet needs the tap's
  activation) and the caption copied. Not tried on a real iPhone yet.
- `social_accounts.provisional`: NULL = never decided, 1 = provisional, 0 = unticked. The live accounts (added 13:59,
  before the column) get it from `add-test-accounts.js --apply` run again (it only marks NULL).
- Page-only CSS/JS in `public/posting.css` and `public/posting.js`, on theme tokens, to move into the B system.

**How to apply:** next steps on Posting: "set aside" (out of the queue), `/go/:code` links per account (due 16 Oct),
the weekly report per account. Ask vetto-ops to re-run the accounts script after #99 is live.

Related: [[accounts-model]], [[posting-queue-design]]
