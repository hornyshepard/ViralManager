# Check v2 for the studio-critic agent

Compare `result-v2.mp4` with the source (`src/source-720-sdr.mp4`). Look at, in this order:
`side-by-side-sheet.jpg`, `emotion-pairs.jpg` (top row source, bottom row result, one column per beat), `watermark-tiles.jpg`.
Say per point: passes / fails, with the frame or beat. Do not soften; this goes to the team before anything is shown.

1. **Watermark**: any trace of DansUGC preview watermark (circle) over the face in any tile? (The final video must never carry the source watermark.)
2. **Emotion, beat by beat** (from rea-video): shock and amazement. Columns, left to right: 0.0s gasp, mouth open, hand at chest | 0.5s hand covers mouth, leans in | 1.5-3.5s eyes wide, holds, small head shake | 3.5-5.0s slight pull back, still covering mouth, disbelief.
   The face should read as: eyes wide open and eyebrows raised high (never pulled together), mouth open in a gasp, then a big amazed smile of disbelief behind the hand, the cheeks lifted by the smile. It must never read as: frowning, eyebrows pulled together or lowered, a worried, scared, anxious or sad look, tears.
3. **The new person** is: a woman in her mid-twenties with dark brown skin, short natural black curly hair in a rounded afro, dark brown eyes, small gold stud earrings, about 25 years old, wearing a plain burgundy hoodie with no logo and no text. Does the age read right? Same person in every frame?
4. **Nothing of the original left**: the original woman's long, pointed, pale pink nails (her nails must be short and natural); the original woman's light-brown hair, loosely tied back; the original grey Nike hoodie and its swoosh; the gold oval ring on the right hand. Look at the hands and nails closely.
5. **Change asked**: none. Is it there in every frame and believable?
6. **Camera and moves**: same angle, distance, push-ins, gestures at the same moments? Numbers: {"source": {"w": 720, "h": 1280, "fps": 30.0, "dur": 5.0}, "result": {"w": 1080, "h": 1920, "fps": 24.0, "dur": 5.041667}, "motion_correlation": 0.64, "face_samples": 21, "face_size_ratio_median": 1.02, "face_offset_median": 0.05}.
   Flags from the numbers: none.
7. **Looks AI?** waxy skin, warped hands or teeth, flicker, objects that melt.
