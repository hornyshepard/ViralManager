---
id: prompt-size-by-job
title: Prompt length follows the job: tiny for one shot, structured for many
stage: 6-clips
kind: principle
applies: video
status: converged
sources: S01, S09, S08, OURS:create-shot-realism
links: motion-only-image-to-video, timed-prompt-architecture, route-cloudflare-today
---
**Starting point.**
- One shot from a still: motion only, about 40 to 150 words.
- A timed clip with several shots, several people and several places: a full structure, 400 to 1,700 words, because the model has no picture for most of it.
- Our engine warns above 2,000 characters for the video call. A swap test that sent about 2,900 characters in one call over three cuts came out half right; it was split into one call per shot.

**Why.** A longer prompt is not better when references already fix the looks: it only gives the model a chance to change something already settled. More cuts and more people need more structure.

**Watch.** Past about 150 words per shot, expect dropped instructions; the sources range from 80 to 260.
