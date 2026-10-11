---
id: route-cloudflare-today
title: What our provider can and cannot do right now
stage: routes
kind: route
applies: all
status: ours
sources: OURS:support.js, OURS:generation-provider, OURS:vimax-notes
links: model-picker, image-model-fit, first-frame-vs-refs, cost-ledger
---
**Images.** `google/nano-banana-pro`: at most 3 reference images, JPEG only, ratios 1:1, 3:2, 2:3, 3:4, 4:3, 4:5, 5:4, 9:16, 16:9, 21:9; about 0.14 to 0.15 USD a call.
**Video.** `bytedance/seedance-2.0-mini`: 4 to 12 whole seconds, 480p or 720p, 0.09 USD a second at 720p, ratios 16:9, 4:3, 1:1, 3:4, 9:16, 21:9, 9:21, at most 4 reference images, a first frame or reference images (not both), a last frame needs a first. The shared provider sends no reference video or audio yet.
**Full model.** `bytedance/seedance-2.0` takes a reference video as a web URL; it refuses video with a real person (no workaround). Video input costs 0.172, 0.372, 0.914 USD a second at 480p, 720p, 1080p. Seedance 2.5 is there too, at about 0.97 USD a second with video at 720p: not worth it for now.
**Voice.** `inworld/tts-2`, `elevenlabs/eleven-v3`.
**Rule.** Show the estimate and wait for a yes before any paid call. No automatic retries.
