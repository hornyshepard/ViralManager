---
id: silent-take-when-dialogue-fails
title: If the speech will not work, make the take silent
stage: 6-clips
kind: recipe
applies: video, UGC
status: single-source
sources: S14
links: line-length-math, failure-audio, failure-prompt-read-aloud, cover-the-talk-with-silent-shots
---
**Starting point.** Write "Zero dialogue. Audio is purely ambient: city, window, muffled traffic." and use the clip as picture, with the voice or captions laid on top.

**Example.** A 12 s clip with too many words left the avatar "perpetually out of breath". The silent shot from the same take was still usable.

**Why.** With no lines the model invents some or reads the prompt aloud ([[failure-prompt-read-aloud]]). A silent take removes the problem.

**Watch.** Say it in the prompt: an empty field is not the same. Check the words fit the time first ([[line-length-math]]).
