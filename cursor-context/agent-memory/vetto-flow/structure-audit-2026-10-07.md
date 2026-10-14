---
name: structure-audit-2026-10-07
description: My read-only structure audit of 7 Oct 2026 - the target IA and top-10 changes I proposed (a proposal, not a decision)
metadata:
  type: project
---

On 7 Oct 2026 Dumitru asked for a platform that is well thought out, comfortable, interactive and suggestive. Order: analysis, then proposal, then plan. I did the structure part (vetto-design did UI, vetto-ops the front-end tech, a researcher cult-ui / Skiper / motion-primitives / Watermelon).

What I proposed (a proposal until Dumitru says yes):
- 5 places + Create: Now (Home as an inbox with inline actions) · Radar (saves, winning ads, accounts, patterns, tensions) · Units (board by stage + one page per unit with tabs Original · Plan · Pieces · Ads · Results) · Post (queue, posted, downloads) · Brand brain. Tests go to the account menu.
- Ranked: 1 inbox Home, 2 one unit page with tabs (merge /radar/:id and /units/:id), 3 plans saved by themselves + one "Make it" with the route preselected, 4 pick/skip state on pieces, 5 live job status instead of 4-5 s page reloads, 6 Create + Cmd-K, 7 nav regroup, 8 suggested defaults from precedents, 9 Alina's phone path with a "Send to Dumitru" handoff, 10 Results tab + "Make another like this".
- Interaction: generalise #81's look-bar pattern (form works without JS; with JS fetch, swap fragments by id, undo toast) rather than a SPA. Money stays a deliberate confirm.

**Why:** the evidence on 7 Oct: 12 finished pieces (about 7 distinct ideas), 0 posted; 3 overlapping "adaptation" lists on a save; 10-15 clicks from save to post.

**How to apply:** when the plan comes back, check which items Dumitru approved before building; the first S steps (Home to /to-post, plans saved by themselves) need no nav decision. Related: [[home-flow-decisions]]
