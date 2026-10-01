---
id: refine-fatigue
title: When a creative is tired
stage: refine
use:
links: refine-iterate, refine-budget
source: zubair-trabzada/ai-ads-claude ads-audit fatigue rules (MIT); irinabuht12-oss/marketing-skills meta-ads-audit thresholds (MIT declared); AgriciDaniel/claude-ads "fatigue only from time series" (MIT)
---
These are rules for paid variants (Spark Ads, Meta). They are not in code yet; the plan is `engine/lib/monitor.js`.

**A creative is tired when at least two of these hold for 3 days in a row:**
- CTR is 20% below its own first 7 days;
- frequency is above 3 over 7 days;
- CPM is 30% higher than 14 days ago;
- the cost per result is 30% above the sprint's target.

**Before calling fatigue, you need:**
- at least 14 days of daily numbers;
- no budget, audience or bid change in the same window, because that is a different cause.

Never judge fatigue from one day or from totals.

**Organic is different.** Daily views falling while the share rate holds means distribution slowed down. The creative is not tired: post the next variation, do not kill this one.

**What to do, in this order:**
1. A new hook on the same picture ([[refine-iterate]], move 1). This is the cheapest refresh.
2. A new format for the same joke (move 3).
3. Kill it, and move its budget by the rules in [[refine-budget]].
