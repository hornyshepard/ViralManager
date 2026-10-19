---
id: swap-benchmark
title: Keep a fixed set of sources to compare before and after any change
stage: swap
kind: recipe
applies: video
status: ours
sources: OURS:character-swap
links: swap-qa-rubric, repair-protocol
---
**Starting point.** Keep two or three sources that represent our cases (a dance with one person, a clip with cuts, a dark phone clip). Before changing a model, a prompt or a route, run the same sources and compare face, outfit, motion match, black bars, sound alignment and cost against the last accepted result.

**Why.** It is the only way to know a change helped. At 0.03 USD a second a 10 s source costs about 0.30 USD per run at 720p with Pruna, and about 1.7 USD per run with Kling at 1080p (0.168 USD a second).

**Watch.** Paid: needs an estimate and a yes. Record the outcome on a test card. Before a full Kling run, probe the riskiest 5 s (about 0.84 USD) and compare it with the source; do not pay for the whole clip to find out.
