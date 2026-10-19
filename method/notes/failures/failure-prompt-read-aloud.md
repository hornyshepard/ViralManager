---
id: failure-prompt-read-aloud
title: The model says your product description out loud
stage: failures
kind: failure
applies: video, UGC
status: single-source
sources: S14
links: dialogue-belongs-to-the-writer, silent-take-when-dialogue-fails
---
- **Symptom.** With no dialogue in the prompt the avatar speaks the prompt's own words ("heavyweight, super structured, boxy..."), or fills the time with "okay, wait".
- **Likely cause.** The model wants the avatar to say something and uses the text it has.
- **Fix.** Put the real lines in quotes ([[dialogue-belongs-to-the-writer]]), or write "zero dialogue" ([[silent-take-when-dialogue-fails]]).
