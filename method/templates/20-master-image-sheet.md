# T20. Master image sheet prompt

Make it after the character, prop, second-character and place images exist ([[master-image-sheet]]). Our image model takes **three** references: character (with the prop on its sheet), place, second character. If you need a fourth, make the sheet in two passes. Show the estimate first: each image is a paid call.

## One block per framing (A full body, B waist-up, C chest-up)
**Shot [A/B/C], [framing].**
Image 1 is the character, image 3 is the location. Place [name] in the location, [framing: where the boots, the head, the shirt graphic sit]. Keep face, hair and outfit exactly as in image 1. She is never small or distant in frame: camera close, slight low angle, [the three place elements that loom behind her and run off the frame edges].
Image 2 is a prop: [what it is, colours, how she holds it]; it never covers her face or the shirt graphic.
[Shot A only: keep one background figure, from image 4: who, what they do, small, clearly secondary, not interacting with her. Shot C: no other figures; they are out of frame.]
Re-render the place and the character in one [period] engine look: [engine vocabulary: [[engine-era-render-language]]]. One lighting treatment: [source, direction, quality].
Uniform texture resolution; nothing sharper than [the sharpest allowed texture]. [Close-up only: no modern detail, no pores, no fabric knit.] ([[texture-ceiling]])
Character and environment share identical material and lighting treatment.
[Failure sentence: "If the location looks like a photo with a [style] character pasted in, or she looks small in the frame, it's wrong."] ([[state-the-failure]])

## Check before it goes to video
- [ ] Face, hair and outfit match the sheet in all three framings ([[director-gate-on-stills]])
- [ ] The shirt graphic and its text are readable ([[brand-visibility-in-frame]])
- [ ] The place is in the same style as the persona
- [ ] The light matches the reference ([[calibrate-the-light]])
- [ ] The prompt was rewritten for these images, not copied from the last piece ([[failure-stale-prompt]])
