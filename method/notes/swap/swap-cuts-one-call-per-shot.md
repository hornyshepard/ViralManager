---
id: swap-cuts-one-call-per-shot
title: A video with cuts is swapped one shot at a time
stage: swap
kind: recipe
applies: video
status: ours
sources: OURS:character-swap, OURS:vetto-production-board
links: swap-first-frame-and-outfit, prompt-size-by-job, swap-original-sound
---
**Starting point.** Detect cuts as a jump against the neighbouring frames, not a fixed threshold. Make one call per shot, each saying "from the very first frame" with the whole outfit; an animate part gets its own anchor; join the parts back with the original sound from t=0. A part under about one second joins the shorter neighbour. Give the video models the short sheet (about 1,400 characters); the picture model keeps the full one. By default every person becomes him unless it is said that only one does.

**Why.** On 11 Oct, one call over a cut kept the second dancer's own shirt and watch; one call over three cuts with a 2,879-character prompt came out half right (1.82 USD). Fixed in the platform.

**Watch.** The estimate lists the parts, the billed minimum of 4 s per part and the cost. `PROMPT_MAX` and `PROMPT_WARN` hold the limits.
