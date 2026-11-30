# dansugc batch of 10, 26 Nov 2026 (new_person.py)

Plan and people: PLAN.md. Budget approved: up to 11 USD. Spent: 7.49 USD (13 first frames 1.95 incl. 3 sleep tries and 1 study retry; 7 Kling 5.54).
Replicate ran out of credit (HTTP 402, not billed) after 7 videos: womens, study, sleep have their frames ready and wait for credit (~2.52 USD).

| # | job | verdict (studio-critic + own check) |
|---|---|---|
| 1 | gut | FAILS: 4-5 small DansUGC circles left on wall and curtain (Kling copied them from the source video; the start frame was clean); camera closer (face 1.5x) |
| 2 | travel | caveat: platform boards sharp with garbled AI text, starts eye level not low angle, flatter handheld (motion 0.28) |
| 3 | gaming | good: joy beat for beat, wall/shelf believable; sofa back changed a little |
| 4 | shopping | caveat: worried frown around 1.2-1.6 s, long nude nails kept (from the start frame) |
| 5 | language | FAILS: worried look from 1 s, looks into the lens, hand on hair not cupping the ear, level centred camera |
| 6 | pets | good: same dog, every beat, sofa and blanket changed |
| 7 | dating | caveat: face lit brighter than the dark hallway, slightly smooth skin |

Lessons:
- Tiled watermarks away from the face survive: Kling repaints the source video, so marks on the background come back. Clean the source video (or check the whole frame, not only the centre tiles) before Kling.
- A big age jump (25 -> 58, language) and a gesture-heavy clip lost the gesture and the angle.
- The framing check gives false alarms on light changes (background edges) and when the face detector locks on a dog or a background face; look by eye before --accept-frame.
- Kling still drifts to worried brows on mixed emotions (shopping, language), as in the shock tests.
- Some "previews" links are the full-quality originals without watermark (sleep, 4K HDR): test only, buy before any use.

## Final (26 Nov, after the credit top-up): all 10 done, 10.85 USD of the 11 approved
- gut v2: the source was cleaned first (temporal median -> 6 circles + 3 "DansUGC" texts found -> ffmpeg delogo; original kept as src/source-720-sdr-wm.mp4), frame v1 reused. No watermark left, framing right; the eyes-shut winces are weaker.
- womens: caveat, wider framing than the tight source close-up (the first frame was already wider), lamp light only partly.
- study: caveat, the night room is there but the face is lit warm, not cool; a small mole on the cheek.
- sleep: FAILS, level and wider than the tilted close-up (I accepted the 3rd frame by eye: wrong call), faint marks where the source's finger tattoo was.
- The 402 "insufficient credit" right after a top-up: Replicate needs a few minutes before the new credit counts.
Final files: final-10/ (01-10 + all-10-vs-original.mp4, ordered best first). deliver/ is the earlier set of 7 (gut v1 with the watermark left in it).
