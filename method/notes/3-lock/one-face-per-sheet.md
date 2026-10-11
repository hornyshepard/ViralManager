---
id: one-face-per-sheet
title: Only one face on the sheet, so the model knows which head to use
stage: 3-lock
kind: recipe
applies: video, realistic
status: converged
sources: S06, S09
links: character-sheet-design, edit-quality-loss
---
**Starting point.** Show the face only in the portrait panel. Crop the other panels from the base of the neck down. If a sheet already has several heads, remove the extras with an edit or an image editor; it does not need to be perfect.

**Why.** Two sources reached the same fix. With many heads the video model may pick the wrong one or reproduce a cut-off head.

**Watch.** When you reference the sheet, say so: take face from the portrait, clothes from the outfit panels, never a cropped head. Edit with a model that does not degrade on every pass ([[edit-quality-loss]]).
