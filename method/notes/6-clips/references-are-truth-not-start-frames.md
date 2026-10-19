---
id: references-are-truth-not-start-frames
title: Tell the model the reference images are the truth for every frame, not a start frame
stage: 6-clips
kind: recipe
applies: video
status: single-source
sources: S20, S15
links: first-frame-vs-refs, inherit-and-not-inherit, master-image-sheet, cut-prose-dialect
---
**Starting point.** Open the video prompt with the roles of the references: "Reference image 1 defines the character... Reference image 2 defines the scene, the light and the framings (this panel is the wide, this one the medium...)". Name the exact text and graphics on the clothing. Close the block with: "The references are not start frames; they are the visual truth for every frame."

**Example.** The mentor prompt does this with two images and four cuts.

**Why.** A start frame fixes one picture. References keep the world the same across cuts.

**Watch.** This is one data point in the CONTESTED choice between a first frame and references ([[first-frame-vs-refs]], TESTS 03). The result was judged by one person's eye and without a control.
