---
name: vetto-visual-preferences
description: How the user wants the Vetto identity applied in UI - English only, Spectrum buttons, light accents, simple and easy to use over decoration
metadata:
  type: feedback
---

On 4 Oct 2026, reviewing the Vetto design beta, the user rejected black liquid-metal primary buttons: "not black, the accent contrast is too high". They want primary buttons light (#FFFFFF / #F3F3F3 fill, #1E1E1E text) with a moving shader stroke in the seven brand gradient colours (#FC1D1D #FEA048 #FCDB1D #1DFC72 #3CE2FF #421DFC #FE48B7). They asked for two extra options to compare, so the beta has Spectrum / Prism / Aura with a switcher.

On 4 Oct 2026 the user chose **Spectrum** as the only primary-button style (drop Prism, Aura and the switcher) and said the UI language is **English, always**.

They also want the Figma STUDY art frames (rosette, flow, ripple, tiles) used "fluidly" across the system, not only on one hero.

**Why:** the Figma board says the bright colours live only in gradients and shaders; UI stays neutral and soft.
Later the same day they said it looked better but was hard to use even for them: "everything must be very simple, very clear, intuitive, easy to use". Usability wins over decorative effects (hover menus, idle animations, moving art behind text).

On 5 Oct 2026 they asked for the morphing hover dropdown (Halden nav) back: "super beautiful and light". It returned as a mouse-only preview; the five section links still navigate on click.

The same day they called the page-to-page entrance "horrible" ("the page seems to jump"): no view transitions, no fade or slide when a page loads, nothing that shifts after first paint (render avatars, copy buttons and field sizes on the server or in CSS).

**How to apply:** for Vetto UI, avoid solid black fills for accents; keep light, quick feedback animations like the nav morph, but never put a primary path behind hover; derive emphasis from light pills, brand-spectrum gradients and the Figma art. Related: [[vetto-design-beta]], [[vetto-rename-and-monday-pitch]].

On 5 Oct 2026, reviewing the Vetto pitch deck, the user praised the moving spectrum gradients ("foarte bine ai facut aceste gradiente") and asked to use them in other apps too. The source is the WebGL glow in `pitch/index.html` (main checkout): seven brand-colour blobs moving slowly, colour weighted by the cube of each blob's weight so overlaps stay saturated instead of turning grey, light film grain, rendered at half resolution, one shared canvas moved into the open view's slot, a static CSS radial-gradient fallback underneath. The same day they said the deck had too much animation ("e bine dar parca e too much"). The calmer version keeps one signature moment per slide (the swipe on the problem slide, the gradient, the flow recording, the slow orbit) and drops letter-by-letter titles except on the opening and the close, blur and spring entrances, automatic ring turns, pulses, confetti and repeating loops.

**How to apply (gradients and motion):** offer the spectrum glow for hero areas, empty states and closing cards in Vetto and other apps. Keep motion quiet: short fade-ups (about 0.6-0.7 s, small distance, no blur), rings that turn only under the pointer, at most one looping element on a screen.
