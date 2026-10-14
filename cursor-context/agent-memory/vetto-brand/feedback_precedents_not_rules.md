---
name: precedents-not-rules
description: Dumitru, 7 Oct 2026 — for content and marketing there are no rules, only precedents; never ask the team to decide a "voice rule"; show evidence from results instead
metadata:
  type: feedback
---

For content there are NO rules, only precedents. The team always tests and experiments; Vetto creates and adapts precedents from what was tried and how it went. A precedent can be followed, adapted or broken; breaking one is an experiment, not a mistake. Dumitru withdrew the "voice question" (casing, "FeedMe" vs "Feed Me", hook 7/8/10): results create the precedent.

**Why:** the brand is still being found by testing; fixed rules (and pushing the team to decide them) would block experiments and contradict "humans decide, system proposes".

**How to apply:**
- Prompts: brand brain entries are `[strong precedent]` (ok/fixed: follow unless the piece calls for something else), `[experiment]` (to confirm: vary freely), `[open]`, `[didn't work]` (status "did not work", PR #79). No "wins", "must", "never" for content (PR #71). The same four words on the page; a new precedent starts as an experiment and only a person changes its strength.
- Checks: only real mistakes (typos, grammar) are warnings with a fix; voice items (casing, name spelling, hook length, Title Case, branding) are precedent hints shown as information with evidence ("10 of 12 finished pieces started with lowercase", best views when posted). Never flag them as violations (PR #72, `textcheck.precedents()`).
- Fixed guardrails that stay: BLOB/logo only with a tick, spend approval. Factual claim checks (Offer section) are not voice.
- Wording in UI/copy: "precedent" or "starting point", not "rule". Never ask Dumitru to "decide the voice"; say "Vetto will show which voice works as precedents from results."
Related: [[consistency-with-flexibility]].
