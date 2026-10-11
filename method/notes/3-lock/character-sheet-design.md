---
id: character-sheet-design
title: A character sheet describes a person, not a scene
stage: 3-lock
kind: recipe
applies: video, photo, realistic, animated
status: converged
sources: S01, S06, S09
links: skin-detail-block, one-face-per-sheet, wardrobe-as-parts, relight-the-subject
---
**Starting point.** Three layouts that worked:
- **Three panels, 16:9**: frontal portrait, front outfit cropped from the neck down, back outfit at the same crop and scale. Plain mid-grey, soft even light, empty hands, feet on one ground line.
- **Four panels, white**: full body front, side and back, plus a medium close-up.
- **Two panels**: full body plus chest-up close-up on an empty background.

Same person in every panel. No scene, no props, no text. The empty background is on purpose: extra elements confuse the video model later.

**Why.** One generation gives a face reference and a body reference together, and you never describe the face again.

**Watch.** Check the result against the prompt. In the delivered final sheet the portrait is cropped tighter than "head and shoulders" and faint freckles remain although the prompt said none; the sheet was still usable, but a prompt is not a guarantee. Ask a chat model to write the prompt from a short description plus an outfit photo ([[plain-request-then-expand]]). Use [[skin-detail-block]] for the longest paragraph.
