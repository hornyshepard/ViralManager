---
name: method-on-piece-page
description: The content method (method/ in the repo) is how pieces are made; #127 shows it on a piece's page (recipe, review grid, manifest, retries); rules and choices
metadata:
  type: project
---

Since 12 Oct 2026, the team works by `method/` (README, playbooks P01-P12, templates T01-T16, notes; GHID-RO for the team). I plan and build flow steps by it. PR #127 (branch `vetto-flow/method-recipe`, based on main because #124 was already merged) puts it on the production page.

**Why:** Dumitru: when the team uses the platform wrongly, credits are spent. The platform should guide step by step and never decide.

**How to apply:**
- Never inject method notes into prompts until a measured test says so: at skills test #1, more notes made the text more generic. #127 has a test that fails if any lib/ file other than method.js reads method/.
- Playbook steps are parsed at start from the Markdown (`N. **S2 Label.** text`), not from a generated JSON. A format change in a playbook breaks `test/method.test.js` (step counts 8, 9, 8, 8, 5, 6, 6, 7, 6, 6, 6, 5).
- Retries = failed builds + picture rounds - 1, counted since `script.written_at`; a legacy failed build (no attempts) counts too. Only a warning.
- Manifest is recorded on page view of a done piece (no hook in production.js finish yet; that is a request to vetto-production/vetto-ops).
- ENGINE-MAP row 8 (format tags in anatomy) is mine but waits: it changes the analysis prompt.
- Open: proposal heuristics (shots >= 4 -> P05) are guesses; tune them from which recipe the team keeps.

Related: [[d2-auto-remix]], [[isolated-worktree-limits]]
