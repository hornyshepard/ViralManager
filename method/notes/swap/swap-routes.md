---
id: swap-routes
title: Pick the swap route by what is in the source
stage: swap
kind: route
applies: video, photo
status: ours
sources: OURS:character-swap, OURS:generation-provider
links: swap-promise, swap-anchor-vs-replace, swap-never-work-around, route-cloudflare-today
---
**Starting point.**

| Source | Route | Cost / status |
|---|---|---|
| A photo or one frame | Nano Banana Pro, then free local steps | about 0.15 USD a try |
| A video with a real person | Pruna `p-video-animate` (anchor picture first) or `p-video-replace` | 0.03 USD/s at 720p; works (8 and 9 Oct) |
| A video with no real person (game, animation) | Seedance 2.0 Mini with the video as reference, parts of at most 10 s | about 0.18 USD/s with video at 720p |
| Same story acted by the persona | key frames, then first/last-frame clips | motion is the model's, not 1:1 |
| Real person through Seedance | refused by ByteDance | do not retry, do not work around |
| Runway Aleph, xAI Grok edit | blocked (9 Oct): needs a Runway key or somewhere to upload the result | revisit if the team adds one |

**Watch.** The engine picks the route and says the cost before the click; the numbers live in `RATES` and `ROUTES` in `engine/lib/character-swap.js`.
