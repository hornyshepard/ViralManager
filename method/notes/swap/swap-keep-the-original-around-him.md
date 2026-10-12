---
id: swap-keep-the-original-around-him
title: Keep the original picture around the new person
stage: swap
kind: recipe
applies: photo, video
status: ours
sources: OURS:character-swap
links: swap-fix-what-the-model-invented, swap-promise
---
**Starting point.**
- **Photo:** composite the model's frame over the original with a mask; register on a horizontal strip that has no person in either image; the correlation should be above 0.95, otherwise pick another strip. Check the edges brightened: a faint ghost of the old person means the mask is too tight (raise dilate, lower threshold).
- **Video:** the optional real-background step keeps the original street or room and puts only the generated character over it (two cut-outs, about 0.0225 USD a second each, then a local composite). It is offered only when the camera does not move. The first result is kept and both are shown side by side.

**Watch.** In rain or snow skip the composite: the drops differ in each frame and the mask covers everything.
