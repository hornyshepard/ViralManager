---
id: master-image-sheet
title: Build one master image from character, props and place, with three framings
stage: 4-plates
kind: recipe
applies: stylised video, persona
status: single-source
sources: S15, S20
links: sheet-then-location-then-scene, storyboard-sheet, references-are-truth-not-start-frames, texture-ceiling, state-the-failure, fidget-prop, supporting-character-stays-secondary
---
**Starting point.** After the character sheet, the prop sheet, the second-character sheet and the place, make one more image that holds them together. One prompt, one block per framing (full body, waist-up, chest-up). Each block starts "Image 1 is the character, image 3 is the location", keeps "face, hair and outfit exactly as in image 1", and says the persona "is never small or distant in frame". Template: `templates/20-master-image-sheet.md`.

**Example.** The sheet behind the mentor video has four panels: the wide two-shot, the medium, the close, and the old man.

**Why.** The video model then gets the framings, the light and the world in one reference. A chat model can write the three blocks for you if you attach the new pieces ([[prompt-template-swap-details]]).

**Watch.** The source used four images in the master prompt; our image model takes three: put the prop on the character sheet, or add the second character in a second edit. The panel layout is inferred from the video prompt: the master image itself was not provided.
