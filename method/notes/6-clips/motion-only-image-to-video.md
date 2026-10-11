---
id: motion-only-image-to-video
title: When a still carries the looks, the prompt describes only the motion
stage: 6-clips
kind: recipe
applies: video
status: converged
sources: S01, S10, OURS:create-shot-realism
links: prompt-size-by-job, one-action-per-shot, opening-state
---
**Starting point.** Say what moves, how much, how fast, and that everything else stays still. Do not re-describe face, clothes or room. Open already in motion.

**Example.** "Shoulders drop slowly; the hand lifts the cup; everything else holds."

**Why.** The reference fixes the look. Anything restated is a chance to change it.

**Watch.** A sentence about the camera ("slow push-in, camera locked otherwise") is part of the motion.
