---
id: swap-resolution-and-delivery
title: Stay at 720p, upscale locally, send big files by URL
stage: swap
kind: recipe
applies: video
status: ours
sources: OURS:character-swap
links: upscale-last, swap-original-sound
---
**Starting point.** Request 720p; upscale to 1080 wide locally and set loudness to -14 LUFS. A request above about 6.5 MB failed with "property input is required": send the video as a temporary URL from the engine's public folder and delete it after the call.

**Why.** At 1080p the model returned two black vertical bars across the whole video.

**Watch.** The post-check looks for black bars. In code: `INLINE_MAX_BYTES`, the temporary folder and the finishing step in `engine/lib/character-swap.js`.
