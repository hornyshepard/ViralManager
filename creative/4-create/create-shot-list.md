---
id: create-shot-list
title: Lock what stays the same, then one prompt per shot
stage: create
use: script
links: create-script-budget, create-story-beats, create-claims, create-shot-realism
source: Ideas from stevenleon30/gossip-pipeline (its visual director: one prompt per scene with duration, emotion and voice line) and the PYNK "The Ad Director" skill (lock character, scene and product before the shot list), both without a license file, rewritten for FeedMe. The prompt rules come from campaign.json and PRODUCTION.md. The capture, light, props, opening and end state come from the Seedance sources of create-shot-realism.
---
A video model forgets between shots. Whatever it is not told again, it changes: the face, the hoodie, the kitchen, the fries.

**Lock first**, what looks the same in every shot:
- **Cast**, at most 3. Original adults with a look a model can repeat: age, build, hair, clothes, one detail. Never a celebrity or a "real customer";
- **The mascot** is called BLOB. Put it in the cast whenever it appears, without a look: that comes from its reference sheet;
- **Capture**: "handheld", or "propped" for a phone on a surface, which does not move;
- **Light**: one named source and its direction;
- **Scene**: one place, its palette, and 3 or 4 named ordinary objects;
- **Food**, at most 3 dishes, each as it looks on the plate.

A new face or a new room is a new lock, not a new shot.

**Then each shot.**
- Each shot runs 1.5–10 s. Together they run from 0 to the end, in order, with no gap;
- A video model renders at least 4 s per shot and bills a shorter shot as 4 s. Use fewer, longer shots, unless the cut is the joke;
- **Opening**: the first instant only. It becomes the still the clip starts on: who, pose, framing, place, light;
- **Prompt**: the motion only, by locked name. One action;
- **Camera** and **emotion**: one move and visible cues ([[create-shot-realism]]);
- **End state**: where everyone is at the last instant, and how they feel. The next still starts there;
- Silent, with no text, logos or phone screens: words are typeset later ([[create-script-budget]]);
- Do not repeat the looks: the engine puts them in each still, word for word;
- The voice is matched to the shot by its timing.

**Example, 10 s, two shots**
Lock: handheld; the desk lamp on the left; Sam (early twenties, curly dark hair, oversized grey hoodie); a student kitchen at night with a coral mug, a charger cable and a tea towel; fries in a paper cone.
- 0–4 s · medium shot, static · bored, heavy eyelids. Opens on Sam at the open fridge. Sam stares in, shoulders dropping slowly. Ends with Sam still there;
- 4–10 s · medium shot, slow push-in · delighted, eyes widen. Opens on Sam turning to the fries, BLOB beside them. Sam leans in, grinning, while BLOB peeks over the cone.
