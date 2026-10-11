---
id: edit-quality-loss
title: Repeated edits lose quality; pick the editor accordingly
stage: 4-plates
kind: principle
applies: photo, video
status: single-source
sources: S06, OURS:persona-realistic-twin
links: edit-by-numbered-changes, one-face-per-sheet
---
**Starting point.** One source says every GPT-image edit makes the image slightly worse; use Nano Banana Pro for edits or a plain image editor for trivial fixes like erasing a head. Ours: a local hue-and-saturation recolour of hair looked fake at full size; ask the model for an edit instead.

**Why.** Two different failure modes, same lesson: choose the tool per edit, and do not chain many passes.

**Watch.** When something needs three passes, regenerate from a better prompt.
