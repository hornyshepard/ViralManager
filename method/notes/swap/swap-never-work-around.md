---
id: swap-never-work-around
title: Never work around a provider's safety filter
stage: swap
kind: principle
applies: video
status: ours
sources: OURS:character-swap
links: swap-routes, likeness-and-originality
---
**Starting point.** If a provider refuses a real person, use another route or a still frame. No masking, blurring, depth silhouettes, face meshes, pitch-shifted voices or a "disable safety checker" switch.

**Example.** An open-source workflow turns the real person into a depth silhouette and a face mesh so a model accepts the clip. We tried it at the team's request on 11 Oct 2026 and the environment's safety check blocked the setup. We do not pursue it.

**What we kept from it.** Draft first then HD, a mask review step, and putting the original audio back.

**Why.** It protects the account and the team, and a refusal usually means a better route exists.

**Watch.** The engine gives a plain message and the right route when a provider refuses.
