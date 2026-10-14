---
name: brand-brain-option-b
description: Brand brain page rebuilt as Option B (8 Oct 2026) in 4 stacked PRs; display names, diff suggestions, summaries as suggestions, Alina read-only; "Spin" chosen for one-line suggestions
metadata:
  type: project
---

On 8 Oct 2026 Dumitru approved Option B ("perfect", "implement the changes"); I built Brand brain as 4 stacked PRs, no merge: #98 read view (8 groups, Edit in place) → #102 suggestions as a diff + Review → #107 summaries as suggestions (`brand_rules.summary`, `kind='summary'`, `scripts/brand-summaries.js`, NOT run on live) → #108 Alina sees only "N suggestions wait for Dumitru".

**Why:** Dumitru: "too much text, hard to navigate"; any new brand-brain words (summaries) only through Use/Edit/Dismiss; prompts must keep the full text.

**How to apply:**
- Display names/groups live in `lib/brandview.js` (PLACES); DB section names never change. New sections fall into a group by prefix.
- Summaries are display only: never in `db.brandText`, versions, precedent reactions or `proposals.recent()`.
- #98, #102, #107, #108 are live since 8 Oct 2026, 14:18 (main `ee25dc6`). The 7 summaries reach live only via `node scripts/brand-summaries.js --db data/engine.db` with Dumitru's yes (vetto-ops runs it).
- Glossary (B review #7, my call on 8 Oct, pending Dumitru): "Idea" = the place (a save and all made from it); one-line suggestions from the analysis = **Spin** ("angle" is taken by Tests/Patterns, "twist" is a Patterns label, "take" collides with filming).
- Local tokens in `public/brand.css` (`--bb-tint*`, the "i", the pill) are to move to style.css when vetto-design's system lands. Related: [[ui-text-less-and-human]], [[precedents-not-rules]].
