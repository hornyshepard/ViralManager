---
name: home-flow-decisions
description: Why Home's content flow counts what it counts (PR #68, #83, #84) and how archived saves fit in
metadata:
  type: project
---

Home shows the content flow, not the sprints (PR #68, live 7 Oct 2026). Choices made, with why:
- **"Next" = closest to a post first** (post ready pieces → free pick-up → approve drafts, admin only → make a plan → film for a plan → fix attention → adapt a save). Why: the month is judged on downloads, and 12 pieces sat unposted.
- **A plan is open** until a piece is made from it or a newer piece is made from the same save. Why: sets of 3 alternatives inflated "waits for material". Nothing is deleted.
- **One source per number, shared with the page it links to:** "saves to adapt" = `batch.adaptable()` (same as "Adapt several"); "ready to post" = `posted.toPost()` (same list and order as /to-post, PR #83, 8 Oct). Why: two pages showing two numbers for one thing erodes trust. Consequence: a done piece with no file counts as ready (it shows "No file" on /to-post too).
- **Posted** = TikTok linked or a `manual_posts` row (Instagram, TikTok photo post).
- **Downloads** on Home = `downloads.summary()` + `downloadsCard()` from routes/posting.js; the greeting line is `goalLine(summary)`.
- **Archived saves** (PR #84, Dumitru 7 Oct: the 26 old unadapted saves, restorable): `radar_items.status = 'archived'` + `archived_from/at/by`; out of canAdapt, Home's items, the Radar grid, /units. On the live copy of 8 Oct the script's --dry-run lists exactly #1-#26; after it: 13 saves, 6 to adapt, 11 units (was 37).
- `radar_items.adapt_status` is dead since PR #64; `lib/next.js` loads production/batch/adapt/posted with dynamic import (lib/html.js imports next.js).

**How to apply:** when adding a Home number, read it from the function the target page uses. Any new list of saves "to work on" must skip `status = 'archived'`.

Related: [[isolated-worktree-limits]], [[shared-scratchpad]]
