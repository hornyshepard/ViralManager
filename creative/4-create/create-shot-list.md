---
id: create-shot-list
title: Lock what stays the same, then one prompt per shot
stage: create
use: script
links: create-script-budget, create-story-beats, create-claims
source: Ideas from stevenleon30/gossip-pipeline (its visual director: one prompt per scene with duration, emotion and voice line) and the PYNK "The Ad Director" skill (lock character, scene and product before the shot list), both without a license file, rewritten for FeedMe. The prompt rules come from campaign.json and PRODUCTION.md.
---
A video model forgets between shots. Whatever it is not told again, it changes: the face, the hoodie, the kitchen, the fries.

**Lock first.** Before any shot, name what must look the same in every shot:
- **Cast**, at most 3. Original adults, each with a look a model can repeat: age range, build, hair, clothes, one detail. Never a celebrity, never a "real customer".
- **The mascot** is called BLOB. Put it in the cast whenever it appears. Name it and say what it does; its look comes from the reference sheet, so do not describe it.
- **Scene**: one place, its light, its palette. Cream, ink and coral where they fit.
- **Food**, at most 3 dishes, each as it looks on the plate.

A new face or a new room is a new lock, not a new shot.

**Then one prompt per shot.**
- Each shot runs 1.5–10 s. Together they run from 0 to the end, in order, with no gap.
- A video model renders at least 4 s per shot, so a shorter shot is cut from a 4 s clip and paid as one. Use fewer, longer shots, unless the cut itself is the joke.
- The prompt says what the camera sees: who, by locked name, does what, in which framing. One action per shot.
- Name the camera (close-up, medium, slow push-in) and the emotion in one or two words, so the face matches the beat.
- Silent. No text, captions, logos or phone screens in the picture: words are typeset later ([[create-script-budget]]).
- Do not repeat the looks in the shot. The engine adds them from the lock, word for word.
- The voice is not in the prompt. It is matched to the shot by its timing.

**Example, 10 s, two shots**
Lock: Sam (early twenties, tall and lanky, curly dark hair, oversized grey hoodie, a silver ring); a student kitchen at night, one warm lamp, cream walls, a coral mug; fries (a paper cone of thick-cut fries).
- 0–4 s · medium shot, static · bored: Sam stares into an open, nearly empty fridge.
- 4–10 s · close-up, slow push-in · delighted: a hand slides the cone of fries onto the counter; Sam turns, grins and grabs one while BLOB peeks over the cone.
