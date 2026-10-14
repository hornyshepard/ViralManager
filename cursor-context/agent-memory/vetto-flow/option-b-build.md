---
name: option-b-build
description: How Option B's Ideas, idea page and Now were built (8 Oct 2026, PRs #100, #104, #110 stacked) and the choices behind them
metadata:
  type: project
---

Built on 8 Oct 2026 after Dumitru's "perfect … implementează" on Option B; no merge by me. Stack: #100 Ideas (base main) → #104 idea page (base b-ideas) → #110 Now (base b-idea). #94/#95 went live at 13:59 (main 94ea959), with the 4 accounts and the 26 saves archived on live.

Choices that are not obvious from the code:
- `/ideas` is the page; `/units` renders the same list (old links, the menu); `/units/:id` stays the full unit with the ads (vetto-ads'). Tabs on `/ideas/:id` are links (`?tab=`), not JS.
- A save is an idea only once it has a one-liner, a plan or a piece; fresh saves stay in the Radar. Older = nothing planned and saved > 7 days ago.
- One stage per save, closest to a post first; "Making" only while rendering (review B #19), drafts are "To approve".
- Poster = middle cell of the 4x3 contact sheet (240x426 cells, 4 px apart), cropped in CSS: img width 405%, translate(-37.449%, -50%). No server image work.
- "Idea" one meaning: the analysis one-liners are "spins" (vetto-brand picked it, 8 Oct; `ONE_LINER` in lib/ideas.js), e.g. "3 spins from the analysis".
- "Make it" on the idea page posts to the chat's make with `back=/ideas/:id` (exact address only); the account shortest today is suggested.
- Now's target: `ENGINE_GOAL=vouchers` (500 from 9 Oct) else downloads (1,500 from 1 Oct), both from daily_downloads; Dumitru chooses 9 Oct.
- Page CSS in `public/ideas.css` repeats vetto-design's B tokens under `.fb`; delete the block once #96 (b-system) is in main.

**Why:** review B ids #5 #7 #8 #10 #11 #12 #15 #19 #20 #22 #24 #30 #32 #39 #45 #47 were fixed in these pages.

**How to apply:** when #96 lands, drop the token block; Related: [[home-flow-decisions]], [[footage-and-accounts]], [[enrichments-2026-10-08]]
