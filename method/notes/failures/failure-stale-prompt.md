---
id: failure-stale-prompt
title: New image, old prompt: the old scenery and light come back
stage: failures
kind: failure
applies: images, video
status: single-source
sources: S15
links: prompt-template-swap-details, calibrate-the-light
---
- **Symptom.** The output keeps the old location or the old lighting although a new image is attached.
- **Likely cause.** The prompt text still describes the old scene: "if I use the old prompt with the new image, it still gives me lighting similar to the old image".
- **Fix.** Rewrite the template for the new image. Keep the structure and replace every place, light and prop detail ([[prompt-template-swap-details]]).
