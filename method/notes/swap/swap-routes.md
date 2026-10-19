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
| A video with a real person | **Kling V3 Omni** (Replicate), the source video as the base, no anchor; probe 5 s first | about 0.17 USD/s; first choice since 15 Oct |
| Same, second choice | Pruna `p-video-animate` (anchor first) or `p-video-replace` | 0.03 USD/s; loose on moves, wrong on swap 2 |
| A video with no real person (game, animation) | Seedance 2.0 Mini with the video as reference, parts of at most 10 s | about 0.18 USD/s |
| Same story acted by the persona | key frames, then first/last-frame clips | motion is the model's, not 1:1 |
| Real person through Seedance | refused by ByteDance | do not retry, do not work around |
| Runway Aleph 2, xAI Grok edit | Aleph on Replicate garbled a jacket print; Grok needs storage | only if Kling fails |

**Watch.** The engine says the cost before the click (`RATES` in `engine/lib/character-swap.js`). Kling as the default is PR 132, open on 15 Oct 2026 and waiting for Dumitru's yes: until it is live the app still offers Pruna first. Kling rests on two clips (Radar #78, House of Errors): a precedent, not a rule. Small text on clothes is a print: show it large in a reference.
