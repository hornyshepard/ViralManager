# Nine of Cups: A2 and A3, v2 (30 Nov 2026)

Two 13.0 s ads: 1080×1920, 24 fps, H.264 High, yuv420p, with a silent AAC stereo track (the song is picked at posting). Hard cuts, no logo, no fake status bar. Nothing was paid for, posted or committed, and no app code was changed.

v2 changes:
1. Each video now has one person: A2 uses only clip 06, A3 only clip 07.
2. On the screen parts, captions sit only on card art or in the empty gaps between the app's cards. The scroll through the reading text is gone.
3. The app was recorded from fresh local data, so the toast reads "Into the wish jar · 1 wish done", like a first-time user.

v1 is kept as `*-v1.mp4`, `*-sheet-v1.jpg`, `screens/*-v1.mp4` and `tools/v1/`.

## Files
- `A2-confession.mp4`, `A3-thinking-about-it.mp4`: the ads.
- `A2-sheet.jpg`, `A3-sheet.jpg`: contact sheets, one frame per second (taken at x.5 s).
- `screens/A2-screen-emperor.mp4`, `screens/A3-screen-star.mp4`: the raw screen recordings, 26 s each, 1080×1920, 30 fps.
- `tools/`: `rec.mjs` (recorder), `caps.py` + `caps.json` (captions), `make.py` (edit). `make.py` reads the slowed clips and the caption PNGs from the scratchpad build folder, so rebuild those if the scratchpad is cleared.

## Screen recordings
- The real app: `node scripts/serve.mjs` on port 8891, `/?demo=1`, system Chrome through Playwright.
- Phone viewport 432×768 at 2.5x, which is exactly 1080×1920, so nothing is cropped or stretched. Touch input.
- Each take starts from a new, empty browser profile, so there is no history. Onboarding: no name, no birth date, "Gently", reversed cards off.
- Flow: Today → Draw → Begin → 1 card → Shuffle → tap a card → it turns → reading → "Your wish for today" → "I'll do it" → "In your wish jar ✓".
- **A2: The Emperor**, "Make a clear plan". Wish: "Tidy one space, like your desk or your inbox, today." An honest random draw. I made 3 first-time takes (Nine of Swords, The Emperor, Five of Swords) and kept the Emperor, because its wish is the most concrete "one thing to do today". This replaces v1's Justice, which came from a profile with history.
- **A3: The Star**, upright, "Start again, gently". Wish: "Send a kind message to someone, or take a short walk outside." To get it, the recorder fed the deck's shuffle one fixed number. It touched only `drawCards` and changed no app code. Every word, picture and animation on screen is what the app really shows for The Star.

## A2 "I have to admit: I don't believe in tarot", only clip 06
Clip 06 is slowed to about 0.71x with motion interpolation (5.04 s becomes 7.0 s). The first 5 s and the last 2 s are different moments of it, so nothing repeats.

| Time | Picture | Caption (where) |
|---|---|---|
| 0–3 s | 06 (slowed), he smiles to himself, camera drifts | i have to admit: i don't / really believe in tarot (above his head) |
| 3–5 s | 06 continues: the camera swings, the knowing smile | but i pull a card / every morning (above his head) |
| 5–6.3 s | Screen: the fan, tap, the card flies to its place and turns | it gives me one thing / to do today. (covers the small "pick 1 card" label completely) |
| 6.3–9 s | Screen: the big card turns to The Emperor and holds | same, on the card's top band over the "IV" numeral; title, faces and name stay clear |
| 9–11 s | Screen: "Your wish for today", tap "I'll do it" at 10.2 s, "In your wish jar ✓", toast "1 wish done" | it gives me one thing / to do today. in the empty gap above "Avoid"; and somehow i / actually do it in the empty gap right above the wish |
| 11–13 s | 06, the last part of the clip: camera settles, eyes close, small smile | real or not, it helps (above his head) |

## A3 "Three weeks of thinking about it", only clip 07
| Time | Picture | Caption (where) |
|---|---|---|
| 0–2.8 s | 07, 0–1.3 s of the clip slowed to 0.54x: "oh no", hand goes to his head | POV: you've been “thinking / about it” for three weeks (over his hair, face clear) |
| 2.8–4.5 s | 07 continues, 1.3–2.4 s of the clip: hand on his head, eyes closed, groaning | the job. (2.8) → the job. the flat. (3.2) → + the text you didn't send. (3.6), one at a time |
| 4.5–5.5 s | Screen: the fan, tap | the card didn't decide for me (in the card band, over the empty holder) |
| 5.5–8.2 s | Screen: the big card turns to The Star and holds | same, in the empty dark band of the card between "XVII" and her face; title "Start again, gently" clear |
| 8.2–10 s | Screen: the wish, tap "I'll do it", "In your wish jar ✓", toast "1 wish done" | same words, in the empty gap right above "Your wish for today" |
| 10–13 s | 07, 2.4–5.04 s of the clip at 0.88x: finger up, looking up (the burst), then he settles, hand on his chest | it got me to decide. (under his chin) |

## Checks done on the sheets and frames
- No caption covers a face.
- No app words peek beside a caption box.
- No text is cut off. Every caption sits inside x 266–892 and y 272–1233.
- No black frames (ffmpeg blackdetect found none).
- No stretching.

## Where it differs from the script, and why
- **One person per video** (team rule): A2 is all clip 06 and A3 is all clip 07. Both are slowed to stretch them. A2's 06 at about 0.71x looks natural.
- **A3 opening is slow:** the first 2.4 s of clip 07 are stretched to 4.5 s (0.54x). On the frames, the fast hand-to-head move (around 0.8–1.0 s) shows a short smear from the interpolation. It is about 5 frames and reads as motion blur at speed. Worth one look on a phone.
- **A3 screen part starts at 4.5 s instead of 5 s.** This leaves 3 s for the burst at the end. All other timings are within ±0.5 s of the script. The list now appears at 2.8, 3.2 and 3.6 s, so the last line stays up for 0.9 s.
- **A3 captions are 2 lines instead of 3** (same words): "POV: you've been “thinking / about it” for three weeks" and "the job. the flat. / the text you didn't send.". With 3 lines the bottom line would have touched his forehead when he leans in.
- **A2 screen caption** keeps the same words, in two places. The first half sits on the card. At the wish shot, the first half moves to the gap above "Avoid" and the second half appears right above the wish, at 9.0 s (the script says 9.4 s).
- **No scroll through the reading.** The card hold is a hard cut straight to the wish block, so no caption ever sits on running text.
- **24 fps** (the speed of the people clips). The screen recordings were resampled from 30 fps.
