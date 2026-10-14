---
name: humans-decide-veto
description: "Core principle from Dumitru (5 Oct 2026): the team decides and always has a veto; the brand is not fixed yet, it is being built; the system must make creating content and ads fast and simple, and learn over time"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 6f1d5a01-0366-4910-9606-e980103a2f8d
  modified: 2026-10-05T08:31:05.883Z
---

Dumitru, 5 Oct 2026, ~10:05 (in Romanian, paraphrased):
- **The goal of this stage:** make the team's life easier in creating content and ads. That means help with analysis, adaptation, iteration, production, posting and promotion.
- **The brand is not fixed.** Voice, key moments, messages and the ideas that work are found over time, "not in one day". The team is only now building the digital persona, so nothing about the brand is set in stone.
- **People decide and always have a veto.** The system always follows what the team says and decides. It must leave them free to adapt, produce and iterate as they see fit.
- **Simple wins.** The system must be easy and simple, so the team can bring in new content quickly and run it through analyse, adapt, iterate, post, promote and iterate again.

**Why:** the team uses the platform daily while still discovering the brand. A system that imposes rules or slows them down works against that.

**Follow-up the same day (~10:10).** Dumitru said rules like "no AI customers", "the AI label" and "reusing content" are warnings only, never mandatory. Two agents were started:
- `warnings-not-rules`: every content block becomes a warning with an override, and the 3 red-line rows become cautions;
- `living-brand`: Trying and Agreed labels, proposals to use, edit or dismiss, and team choices fed to the prompts.

What stays hard: BLOB only with a tick (his own rule), spend approval, technical checks.

**How to apply:**
- Never push the team to confirm the Brand brain. Rows are working hypotheses, and "to confirm" is normal.
- Propose; never impose. The machine's checks advise, and a person can override them. Only two things stay hard, because the team set them: BLOB only with a yes, and approving spend. "No AI customers", the AI label and content reuse are warnings, by Dumitru's decision of 5 Oct.
- Learn from the team's decisions over time (choices, edits, rejections, results). Propose updates, and apply only with their yes.
- Prefer fewer clicks and fewer choices over more features.
- Related: [[no-blob-without-confirmation]], [[content-unit-flow-priority]], [[explain-simply]].

**Built and live on 5 Oct 2026, ~10:45** (main 50d5a37, 226 tests):
- **#51, the living Brand brain.** It shows "Trying" or "Agreed for now". Suggestions have Use, Edit or Dismiss, and "Load the 5 Oct proposals" is a button nobody has clicked on live yet. It also shows "What we're learning", passes teamChoices into the prompts, and has the "Suggest updates from our choices" button (about $0.05).
- **#52, warnings instead of rules.**
  - It covers the AI label tick, the statics checks (now "Draw anyway"), stills from other creators, and the song rights tick.
  - The 3 red lines became "Caution" rows, live as rows 12-14.
  - Prompts now say the team wins.
  - Overrides are logged in the `overrides` table.

Still hard: BLOB with a tick, spend approval, technical checks, and "original adults, not celebrities" in the video model prompt.
