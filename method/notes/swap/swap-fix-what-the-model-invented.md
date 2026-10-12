---
id: swap-fix-what-the-model-invented
title: Patch invented objects from another moment; fix hands locally
stage: swap
kind: recipe
applies: photo
status: ours
sources: OURS:character-swap
links: swap-keep-the-original-around-him, swap-qa-rubric
---
**Starting point.** Where the old person hid the background, the model invents plausible objects (bottles on a counter). The truth is often visible in another moment of the same video; patch from that frame, tracing the edges from grid images (read the labels, not the screen position). The fill colour that worked was the 95th percentile of a band next to the old person's edge; plain or median fills brought ghosts of a kettle or a doubled plug.

**Hands.** The model copies the old person's manicure, rings and bracelets. Fix nails locally to finger colour. Do not erase rings or bracelets locally; name them and offer one more paid try with the hands described.

**Watch.** The first nail fix was too light (skin sampled from pale pixels); sample from healthy skin.
