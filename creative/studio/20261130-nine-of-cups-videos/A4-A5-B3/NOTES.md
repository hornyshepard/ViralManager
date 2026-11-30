# Nine of Cups: A4, A5, B3 (30 Nov 2026)

No paid calls. Everything is cut from footage we already had and from screen recordings of the real app.

## v2 (30 Nov, after review)
- **A4:** the scroll through the reading is gone. The turned card is held, then a hard cut goes straight to "Your wish for today". The screen caption now never sits on app text. On the card it sits on the card art under the figure, clear of the number and the name. At the wish it uses the same words as two one-line boxes, each in an empty gap: "so now every morning: one card," between "If this happens" and "Avoid", and "one thing i do differently" right above the wish.
- **B3:** the app shows only clean frames: Today and the deck (tap Draw), shuffling, the fan, the tap, the small card turning, then Ace of Swords turning over large and held. Then a hard cut to the wish block, with no scrolling. Every caption on the app was placed by reading the frames: it sits in the dark band with no app words and no bright card art behind it for the whole time it is shown. "Nine of Cups / is built for that minute." sits on the card's dark top, under its number, above the painted face and far from its name. The soft dark band (black 45 %) is built in, but no spot needed it. Voice timing, words and length (16.13 s) are unchanged.
- **A5:** unchanged, approved.
- v1 is kept as `A4-same-tuesday-v1.mp4`, `B3-voiceover-v1.mp4`, `B3-picture-v1.mp4`, their `*-v1-contact.jpg` and `B3-timing-v1.json`.

## Files
| File | Length | What |
|---|---|---|
| A4-same-tuesday.mp4 | 12.0 s | "The same Tuesday for three months". Clip 02 only + the app (The Fool). |
| A5-three-things.mp4 | 14.0 s | "Three things that fixed my mornings". Clip 02 only + the app (Ten of Cups). |
| B3-voiceover.mp4 | 16.13 s | "You don't have to believe in tarot". Voice Aria, captions on the real voice. Clip 02 only + the app (Ace of Swords). |
| B3-picture.mp4 | 16.13 s | Same cut and captions, silent track (for another voice or a song). |
| B3-timing.json | | Every line, chunk and word with start/end in video seconds, where each chunk's caption sits and why, and each picture segment with its source in/out and speed. |
| *-contact.jpg | | One frame per second (taken mid-second), tiled. |
| screens/ | | The raw screen recordings used (1170x2532, 30 fps) and their tap/scroll marks and the reading each one drew. |

All videos: 1080x1920, 30 fps, H.264 High, yuv420p, AAC stereo 48 kHz. A4, A5 and B3-picture carry silence; a person picks the song when posting. No black frames (ffmpeg blackdetect).

## One person per video
Team rule (30 Nov): each video shows only one person, so it feels like one real human. All three use only clip 02 (the woman on the sofa with the dog). Clip 02 is 5 s long:
- **A4:** 0-2.3 s of the clip at 0.77x for the opening beat, 2.3-5.0 s at 0.69x for the ending. No frame shows twice.
- **A5:** three different moments, each at about half speed (0.53x, 0.53x, 0.46x), with motion-made in-between frames (ffmpeg minterpolate, mci). The second beat is punched in 8 % and the third 15 %, so the three beats read as three shots.
- **B3:** the whole clip once, at 0.84x then 0.87x, with an 8 % punch-in as line 2 starts. Then only the app.

## Screen recordings
- **How:** the real app, `node scripts/serve.mjs` on port 8892, `/?demo=1`, in headless Chrome through Playwright. Phone viewport 390x844 at 3x, recorded with the Chrome screencast (about 54 frames a second) and rebuilt at 30 fps.
- **Setup:** onboarding was done off camera (name "Mia", a birth date, two parts of life). The timezone was set to the Azores so the home screen says "Good morning".
- **App untouched:** the app's code was not changed, and the card is whatever the app drew.
- **Flow recorded in every take:** Today → Draw → Begin → Shuffle the deck → tap one card in the fan → it turns → the reading (the big card turns, its text) → down to "your wish for today" with "I'll do it". The edits only use the clean parts: no scrolling is shown in A4 or B3 v2.

Cards:
- **A4:** The Fool, "Take the first step". Wish: "Try one small thing today that you have never done before."
- **A5:** Ten of Cups, "Come back home". The screen part only shows the tap and the card turning.
- **B3:** Ace of Swords, "See it clearly". Wish: "Finish one sentence today: 'What I really need to decide is…'"

The 1170x2532 picture is scaled to 1080 wide and cropped to 1920, with no fake status bar. The crop sits lower on the card (the title stays visible) and at the bottom for the wish step.

## Captions
- **A4/A5:** TikTok Sans Bold 54 px (50 px for the two one-line boxes on the A4 wish shot). Lowercase as written, black on white rounded boxes, inside x 150-930 and y 300-1162. Over clip 02 they sit on the wall above her head.
- **B3:** TikTok Sans Bold 60 px, white with a soft dark shadow. One short line at a time, built word by word on the real voice (MLX Whisper word times, checked against the pauses). On clip 02 they sit above her head (y about 690), because her face fills the lower middle. On the app they sit in empty dark areas: y 583, then 500/484 above the deck, shuffle and fan, then 394 on the card's dark top, then 935 in the gap right above the wish.

## Compromises
- **A5 slow motion:** A5 needs 10 s of one person from a 5-s clip, so it runs at about half speed. It looks like a calm slowed morning, and hands and the dog's fur hold up in the checked frames. Watch the last beat (the dog stroke) on a phone.
- **B3 length:** B3 is 16.13 s, not ~20 s. The Aria take is 14.6 s and the video ends 1.5 s after the last word.
- **B3 caption height:** B3 captions change height between the clip and the app, and a little between app screens (583 → 500 → 484), so they always land on an empty area.
- **A4 caption on the card:** the A4 card caption sits on the lower card art (the figure's feet and the plinth).
- **No touch dots:** taps don't show on the screen recordings, which matches an iPhone screen recording.

## Rebuild
Scripts are in the session scratchpad (`a4a5b3/`):
- `record.cjs`: one Playwright take.
- `captions.cjs`: caption pictures from HTML.
- `build.py`: cut, captions, caption placement from the frames, voice, contact sheets. The v1 scripts are kept as `build_v1.py` and `captions_v1.cjs`.

To use another voice: transcribe it the same way, replace `voice/aria-words.json` and the silence starts in `build.py`, then run `python3 build.py B3`.
