---
id: repair-protocol
title: Fix the one thing that broke, retry at most twice, then change the plan
stage: 9-check
kind: recipe
applies: all
status: converged
sources: S10, S11, S06, OURS:create-shot-realism
links: qa-rubric, draft-then-final, free-fixes-first
---
**Starting point.** Diagnose first, change one input, re-run on a cheap draft. An action that smears: drop clauses until one remains. A glitch: add one named negative. Identity drift: strengthen the lock line, not the whole prompt. At most two retries per shot. Compare against the same model and settings. Do not rewrite untouched sections.

**Why.** Rewriting everything hides which change helped.

**Watch.** After two failures, change the shot (framing, action, base image), not the adjectives.
