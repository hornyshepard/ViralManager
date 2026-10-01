---
id: refine-budget
title: Move money in small, reversible, approved steps
stage: refine
use:
links: refine-fatigue, question-hypothesis
source: zubair-trabzada/ai-ads-claude ads-budget rules (MIT); AgriciDaniel/claude-ads mutation-plan contract (MIT); rewritten
---
These are rules for paid variants. They are not in code yet. Break-even means the most a result may cost and still pay off; the sprint sets it.

| Signal (all must hold) | Move |
|---|---|
| cost per result ≤ 70% of break-even for 7+ days, frequency < 2 | scale +20%, then wait 3–5 days |
| cost per result above break-even for 5 days | cut 30–50% |
| cost per result at 2× break-even for 3 days, or no result in 5 days | pause |
| one channel delivers results at 2× the rate of another | shift 20% of budget toward it |

**Every move is a plan before it is an action:**
- the object (campaign, ad group or ad);
- before → after;
- the reason, with numbers;
- the ceiling: the maximum daily budget and at most +30% per step;
- who approves;
- an idempotency key, so the same change never applies twice;
- how to roll it back.

Nothing applies without an approval click (APP-SPEC principle 1). Retrying a failed "create" must never create a second campaign.

When the evaluator reaches 80% agreement with Gate 1, it may auto-apply moves that only reduce risk (pause, cut). It never auto-applies moves that spend more.
