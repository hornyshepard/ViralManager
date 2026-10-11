# T10. Outpaint reframe, 16:9 to 9:16

Fill only for a finished 16:9 cut ([[reframe-by-outpaint]]). Prefer to make vertical from the start.

```
GENERATIVE REFRAME 16:9 to 9:16. Outpainting only; the original picture is never cropped, zoomed or moved.
INPUT: [source] duration, resolution, frame rate, [N] shots, finished sound.
OUTPUT: 1080x1920, same frame rate, exact duration, same cut points. Audio: the source passed through, nothing generated.
HOW THE FRAME IS BUILT: top and bottom only. The picture is fitted to the full width, centred vertically; zero generated pixels at the sides; the middle band is the original; the new bands are [H] px above and below. Never moves, never changes size across the whole video and every cut. Seams invisible.
BANDS: environment only. No new people, hands, faces, animals, food, phones, screens, text or logos. No duplicate of anything in the picture. Bodies cut by the edge continue as clothing only. Keep lens perspective. Carry every camera move with matching parallax. Change the bands on the same frame as every cut.
SHOT BY SHOT: [time]: ABOVE ... BELOW ...
AUDIO: nothing is generated; silence is better than any new sound.
```

| Output | Fitted picture | Band each |
|---|---|---|
| 1080 x 1920 | 1080 x 608 | 656 px |
| 1080 x 1080 | 1080 x 608 | 236 px |
| 1080 x 1350 (4:5) | 1080 x 608 | 371 px |
