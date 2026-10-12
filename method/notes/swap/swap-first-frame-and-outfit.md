---
id: swap-first-frame-and-outfit
title: Say "from the very first frame", name the outfit, describe the face
stage: swap
kind: recipe
applies: video
status: ours
sources: OURS:character-swap
links: wardrobe-as-parts, swap-anchor-vs-replace
---
**Starting point.** The prompt says the swap is true from the very first frame and gives the exact outfit (for our realistic man: short pale-blue zip-up jacket with a small stand-up collar, no lapels, open over a white crew-neck tee). It also describes his face (narrow face, long prominent nose).

**Why.** Otherwise the first half second keeps the original person's clothes, the jacket turns into a lapel overshirt, and the face drifts to a generic one with pink hair.

**Watch.** The check after the video looks for the old clothes in the first frames. In code: the swap prompts composed in `engine/lib/character-swap.js`, the short sheet in `characters.describeShort`.
