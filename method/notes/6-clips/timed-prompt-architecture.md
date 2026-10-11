---
id: timed-prompt-architecture
title: A multi-shot clip prompt has a fixed order of blocks
stage: 6-clips
kind: recipe
applies: video
status: converged
sources: S08, S09
links: seat-map-and-backgrounds, timecodes-touch-and-sum, sound-policy, canonical-lines
---
**Starting point.** Use `templates/07-clip-timed.md`. Order: logline (duration, ratio, what happens, the cut trick); opening state; REFERENCES (handle, what to take, what to ignore); LOOK (one paragraph); CHARACTERS (two or three traits, how they speak, one behaviour); prop rules; WHERE EVERYONE IS; WHAT IS BEHIND EACH; SHOTS; SOUND; KEEP CONSISTENT (8 to 14 one-line rules).

**Why.** The model reads geometry before action; each shot is self-contained (camera, who is where, background, action, light); the last block repeats the things it tends to break.

**Watch.** Always write the full prompt, never "same as before". Keep earlier corrections unless removed on purpose.
