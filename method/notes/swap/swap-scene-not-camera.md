---
id: swap-scene-not-camera
title: Write the scene, the pose and the light, never the camera position
stage: swap
kind: recipe
applies: photo, video
status: ours
sources: OURS:character-swap
links: swap-camera-distance, swap-pick-the-moment, lighting-stated-physically
---
**Starting point.** Three fields, each with one job.
- **Scene:** the place and what the person does. Never where the camera is: "seen from inside the fridge" made the model draw a fridge door and pull the camera back.
- **Pose:** place and size in the frame, where the frame cuts the body, arms, head, gaze, expression. Without it the model makes him smaller and shows more body.
- **Light:** how dim and from where. The model lights the persona like a studio portrait unless told the picture is dark; in a dark room say "dark and underexposed".

**Watch.** For a second key frame of the same video, pass the first finished frame as the scene reference, so his light and size match.
