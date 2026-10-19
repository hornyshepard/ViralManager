---
id: texture-ceiling
title: Nothing in the frame may be sharper than the sharpest allowed texture
stage: 4-plates
kind: recipe
applies: stylised, persona
status: single-source
sources: S20
links: engine-era-render-language, face-needs-framing, master-image-sheet
---
**Starting point.** Set a ceiling in words: "uniform texture resolution; nothing sharper than her shirt". For close-ups add: "the close-up must not gain modern detail: painted-on skin shading, no pores, no fabric knit".

**Example.** Both the full-body and the chest-up prompts carry the same sentence.

**Why.** Models add detail as the camera gets closer, and that breaks a stylised look. It is the mirror of the realistic case, where faces turn plastic in wide shots ([[face-needs-framing]]).

**Watch.** Our Fred tests show the same drift: eyes and hands move towards sharp detail, and we fix it locally with blur and grain afterwards.
