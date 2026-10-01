---
id: question-sample-size
title: How many views before a verdict
stage: question
use:
links: question-hypothesis
source: irinabuht12-oss/marketing-skills ab-test-analyzer formula (MIT declared); checked and implemented in engine/lib/evaluate.js
---
Views needed per variant for a two-proportion test (95% confidence, 80% power):

```
n = 7.85 × (p1(1−p1) + p2(1−p2)) / (p2 − p1)²
```

Here p1 is the baseline rate and p2 = p1 × (1 + the minimum effect). The engine computes this in `requiredSample()` and shows it next to the locked rules.

| Share-rate baseline | +20% | +30% | +50% |
|---|---|---|---|
| 0.5% | 85,900 | 39,900 | 15,600 |
| 1% | 42,700 | 19,800 | 7,700 |
| 2% | 21,100 | 9,800 | 3,800 |

What follows from the table:
- **Small lifts on share rate need large audiences.** If a variant cannot reach n before the decision date, test a bigger difference (+50%), or move the test to paid with equal budgets (Spark Ads). Do not lower the bar.
- **Hook rate and like rate have bigger baselines, so they need fewer views.** At a 25% hook-rate baseline, +20% needs about 1,200 impressions per variant.
- **Never stop early because p dipped under 0.05 on a Tuesday.** Every extra look is another chance for noise to pass.
