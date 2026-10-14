---
name: real-background
description: "Real background" step after a character swap (11 Oct 2026) - why it exists, cost, measured numbers on Noah, the camera-check thresholds and why, Fred's PS2 finishing, what stays AI, Genjustsu refused
metadata:
  type: project
---

Built 11 Oct 2026 evening as PR #120 (open, merge waits for Dumitru) on his "da." (DECIZII: Genjustsu is not installed; its core hides the real person as a silhouette/mesh and changes the voice to get past Seedance's filter = the forbidden filter workaround; nothing copied from it). The step composes locally AFTER generation and hides nothing from any model.

- **What it is:** keep the original street/room, put only the generated character over it (lib/real-background.js + the step in lib/character-swap.js, `background` JSON column). The model redrawing the whole background is what reads "so AI" (street breathes: flicker 0.85-0.92 vs 0.18 original on Noah).
- **Cost:** two bria/v-rmbg-3.0 cut-outs at ~$0.0225/s each (original + result); 11 s = $0.50, 15 s = $0.68; the original's cut-out is kept for a new try (like the anchor). bria needs an https URL (data URI failed), so the public tunnel must be up.
- **Measured, Noah + Frank, through the platform with the 11 Oct paid files (free):** original person showing 0/329 frames, street 1.44/255, flicker 0.20 (orig 0.18, without 0.92). The hand pass v2 measured with the same code: 1.71 and 0.22, plus small left-edge residue in 57 frames. ~44 s local for 11 s.
- **Camera check thresholds (calibrated 11 Oct):** fixed Noah 0.96-0.97 still share; ±1 px jitter passes, ±3 px passes at 0.82 (borderline, acceptable), shake ±8, pans, zoom 4-10%, a camera that moves only in the last second (tomonenine) and a video whose first 2 s differ (abadieeee) fail. Real fixed TikToks (k1ng_jen, kfc_france) pass.
- **Fred (PS2):** free test with a Vision cut-out: sharpening brings out compression blotches on flat painted skin -> PS2 = no unsharp, grain 1.0 on him; the street fill keeps grain 1.4. A paid Fred test (ps2-dance-final.mp4, 11 s) would cost $0.50, waits for a yes.
- **Still AI (say it):** his face and body are generated; his colours are not relit to the street; other people in frame stay as the model redrew them; the original's shadow is not handled.

**Why:** Dumitru liked the hand-made Noah version because the street stopped looking AI; the team picks between both versions.
**How to apply:** offer it on fixed-camera swaps; never fill hidden street from the current/nearest frame (seams); for a new look, test finishing for free with a Vision matte first. Related: [[characters]], [[free-local-verification]].
