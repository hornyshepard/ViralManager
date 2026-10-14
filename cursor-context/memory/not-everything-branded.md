---
name: not-everything-branded
description: "Dumitru, 5 Oct 2026: not all content needs to be branded or unique; like people, a brand can be different and similar to others at the same time. The swap test is a lens, not a goal"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 6f1d5a01-0366-4910-9606-e980103a2f8d
  modified: 2026-10-05T08:52:41.963Z
---

Dumitru, 5 Oct 2026, ~10:50: "the basic idea is that not all content needs to be branded; even my presentations said it. Not everything has to be unique: many human personalities can be different and similar at the same time. Remember this."

**Why:** FeedMe is building a human-feeling digital persona. Plenty of good content is simply relatable or funny, with little or no brand in it, as a person's posts would be. Forcing every piece to be "only FeedMe" works against that. My 5 Oct audit wrongly called "generic text" the top problem.

**How to apply:**
- Treat the swap test ("could another brand post it?") as information about how branded a piece is, never as a pass/fail goal or a reason to rewrite on its own.
- Don't push an anchor, the end clip, the name play or the logo into every piece. Branding is a per-piece choice the team makes.
- Never report "too generic" as a defect by default. Ask what the piece is for.
- Related: [[humans-decide-veto]], [[content-unit-flow-priority]].

**Built and live on 5 Oct 2026, ~11:40** (PR #56, main c9e0da4, 239 tests):
- **The swap test is information only.** It shows "How branded: only FeedMe / any food app / any brand", and nothing is rewritten automatically.
- **"Make it more FeedMe" runs on demand,** at about $0.01-0.03, with Undo.
- **Branding is chosen per production** (`productions.branding`): "Human, no brand", "Light" (the default) or "Branded". Variants inherit it.
- **The brand end clip is a per-video tick** (`end_clip_on`). It is ticked by default only for "Branded".
- **Prompts:** the anchor is optional.
- **Docs:** CONTENT-BRAIN and the creative notes were softened to match.
