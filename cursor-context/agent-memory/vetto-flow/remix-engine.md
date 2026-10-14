---
name: remix-engine
description: The originality engine of 8 Oct 2026 (Marino + Dumitru "da, începe 1, 2, 3"): 3 remixes per idea (#113) and the free "Everyone's doing it" check (#115, stacked); choices, costs, gotchas
metadata:
  type: project
---

Built 8 Oct 2026 evening, no merge, $0. #113 (base main) → #115 (base vetto-flow/remix). Screenshots on vetto-flow/pr-shots (parent chain 56ccafc → 278e862 → 26299b7).

Choices that are not obvious from the code:
- Two steps so 3 full plans are never paid: one text-only `remix` call (~6-6.5k tokens in, ~$0.05 est., `REMIX_USD`) writes 3 short remixes; "Use" sends one to the adaptation chat as the team's message and adaptChat writes the plan (~$0.07). A plan via remixes ≈ $0.12; each Try again +$0.05.
- A plan asked with a remix's Use saves itself (`adapt_messages.remix` column → savePlan in answer()), so using a 2nd remix loses nothing. Other chat plans still need "Save" (D2 decides that).
- Remixes are the default path now: idea Next "Remix it" (a POST form, the one primary), Now "Remix a save · N" → `/ideas/:id?tab=plan#remix`; part by part stays one link away (Radar page line, Plan tab).
- Audience axis: `contextFor({accountId})` (vetto-brand #111, sync, returns a string or null) for the account Make it would suggest, else `contextFor({persona: ['Jane','Nico','Andrew']})`, else ICP + accounts' "For whom". Guarded `import('./audience.js')`. Verified with a temp merge of #111.
- Fresh check thresholds in `originality.LIMITS` (format 3/8 brands, mix 1/3, same hook .6, words .5, scenes .6). Shape match = framework+opening+production+payoff equal and framework ≠ "other" (3 labels matched too much). Mix match = 2 shared "telling" words (≤3% of texts, not the original's, not FeedMe's, generic words in STOP). On real data: #74 format Everyone's doing it (9 brands, Meme ads), my 3 hand-written remixes Fresh; #72/3 Common (kept the template's labels); #64/3 Common (literal repost).
- "Everyone's doing it" → button "Use anyway"; never a block.

Gotchas: html`` escapes `'` as `&#39;` (tests must match it); sqlite `readfile()` stores a BLOB (CAST AS TEXT); `teamChoices()` needs the full schema (import server.js in an ad-hoc test); "Try 5 hooks" (batch.test) times out under load, passes alone.

**How to apply:** #113/#115 are live since 8 Oct. Replace `REMIX_USD` with the real `remix` average from the generation log. The automatic part of D2 is now remixes, not a plan: see [[d2-auto-remix]] (#121). Related: [[option-b-build]], [[home-flow-decisions]], [[enrichments-2026-10-08]]
