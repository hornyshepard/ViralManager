---
id: prompt-template-swap-details
title: Keep one template prompt and swap only the details for the new piece
stage: 6-clips
kind: recipe
applies: video, images
status: single-source
sources: S15, S14
links: plain-request-then-expand, revise-a-timed-prompt, failure-stale-prompt
---
**Starting point.** Keep a prompt that worked. For a new piece, give a chat model the old prompt, the new images or screenshots and the new script, with: "adjust it for the attached character, location, lighting and script; give me only the details for the new elements; swap out anything that no longer fits". What matters is the template (the cuts, the camera behaviour, how the character speaks and moves), not the old specifics.

**Example.** A hoodie prompt became a jersey prompt by attaching a screenshot of the new avatar and the jersey. It was shown in two separate sessions.

**Why.** The structure that worked travels; the details change.

**Watch.** Read the result for leftovers of the old piece ([[failure-stale-prompt]]). The chat call is a paid call in production: ask first.
