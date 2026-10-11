---
id: timecodes-touch-and-sum
title: Segments touch end to end and add up to the declared length
stage: 6-clips
kind: recipe
applies: video
status: converged
sources: S11, S08, S10
links: timed-prompt-architecture, line-length-math
---
**Starting point.** Segments of 2 to 5 s, written 0–4 s, 4–8 s. The last end equals the declared duration. Give every beat a time (bite, grab, tap, look). A spoken line gets a start and end. A line should not cross a cut unless the transition depends on it. Without an audio input, times resolve to about half a second, so skip hundredths.

**Why.** Declaring 30 s and listing 24 makes the model stretch the last beat. A total with no segments drifts after about six seconds.

**Watch.** Run `method/tools/check-prompt.mjs` before paying for a clip.
