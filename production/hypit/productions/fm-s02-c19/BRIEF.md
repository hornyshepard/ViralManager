# Brief: concept #19, sprint 2

**Goal.** The first video made by the platform's production path (system/INTEGRATION-PLAN.md, stage 2): a 10 s vertical FeedMe video from the engine's shot list, to prove the path and to show at the 1 Oct review's follow-up that generation works.

**Concept.** "The fridge won't decide. Your thumb will." (sprint 2, Core Message "The hardest part of food is choosing. Let one swipe do it."). The concept has not passed Gate 1 yet; this is a technical trial, not a variant in test.

**Source.** `shots.json`, written by the engine on 4 Oct 2026 with the stage 3 shot list (PR #11): three shots of 4, 3 and 3 s, BLOB as the mascot, a roommate (Robin), a delivery bag; three on-screen beats; no voice.

**Constraints.**
- BLOB stays on-model: the reference sheet from `~/Documents/blob-framework/ref/source-sheet.png` (copied to `assets/blob-sheet.png`).
- Words on screen are typeset (Barlow Condensed, cream, ink, coral), never generated.
- Realistic AI content gets the TikTok AI label if it is ever posted.

**Paid scope.** Cloudflare Workers AI on FeedMe's account (prepaid credits), through `packages/provider-cloudflare`.
- Estimate: 3 × Nano Banana Pro 2K (about $0.40) + 3 × Seedance 2.0 Mini, 4 s at 720p (12 s × $0.09 = $1.08). About $1.50 in all.
- Agreed ceiling: about $1.50, stop at $2 (Dumitru, 4 Oct 2026). Generation waits for his explicit "yes" on the estimate.
- No automatic retries. The first "insufficient balance" stops everything. A failed or poor clip is shown before another is paid for.
