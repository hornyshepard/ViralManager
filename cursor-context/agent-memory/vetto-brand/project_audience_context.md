---
name: audience-context
description: Marino's "creative strategist" built 8 Oct 2026 as audience context sheets in the Brand brain (PR #111 contextFor, #112 sheets as suggestions); how they reach prompts and what is still to run
metadata:
  type: project
---

Dumitru approved on 8 Oct 2026 (evening, "da, începe 1, 2, 3") the creative strategist Marino (head creative) asked for: a "context maker" for an audience far from you (age, films, music, what they like). Built as two stacked PRs, no merge:
- #111 `lib/audience.js` `contextFor({ accountId, persona }) → string | null` (+ `entriesFor` as data). Only used/written Brand brain entries named "Audience context: <who>"; account sheets match by ct, name or @handle ("Audience context: Meme account"); persons by first name.
- #112 seven sheets (Jane, Nico, Andrew, FeedMe, Dublura, Meme, Alina accounts) in `system/AUDIENCE-CONTEXT.json`, `scripts/audience-context.js --db --dry-run|--apply` (backup, idempotent, a dismissed sheet stays dismissed), page rendering in "Who we talk to" as "Context: …".

**Why:** Marino: the 30% that makes the difference is building for a real audience, not following the trend; the team decides each sheet (Use/Edit/Dismiss), sheets are experiments with low confidence.

**How to apply:**
- `db.brandText()` and `brandSections()` leave "Audience context:" entries out on purpose (else ~1,000 words of all seven sheets in every prompt). Do not undo that; prompts get them only via contextFor.
- After merge, the script on live needs Dumitru's yes (vetto-ops runs it). Then each sheet waits in Review.
- The account cards on /account-plans were empty on 8 Oct; when Alina fills "For whom", compare with the account sheets and propose edits (Spin-free: a normal suggestion).
- A weekly proposal can now come from results per account: which sheet's guesses held (Saves that caught them vs posted numbers).
- Spyglass getComments failed twice on 8 Oct ("triggerAndWait can only be used from inside a task.run()"); getMedia worked. Comments may need a retry later for real "Words" evidence.
- New screen word: "Context" (asked vetto-design to add it to the glossary). Related: [[precedents-not-rules]], [[brand-brain-option-b]], [[ui-text-less-and-human]].
