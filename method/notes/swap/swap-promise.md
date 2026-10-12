---
id: swap-promise
title: A swap promises that only the person changes
stage: swap
kind: principle
applies: video, photo, realistic
status: ours
sources: OURS:character-swap
links: swap-routes, swap-never-work-around, swap-qa-rubric
---
**Starting point.** Our character takes the place of a person in a photo or a video; the room, objects, light, framing and (for video) the moves and the sound stay as they were. Every step exists to keep that promise, because an image model changes far more than it is asked to, and the fixes are cheap and local once you know where to look.

**Example.** Fridge video, 8 Oct 2026: the first try changed the camera distance and added bottles; the final kept the original frame around him.

**Why.** The team sends a piece because of its place, timing and mood. A swap that changes them has thrown the piece away.

**Watch.** Say plainly what the source's real person contributes: the swap removes them but uses their performance. In code: `engine/lib/character-swap.js`.
