# Route B: a video from a reference video

Part of the `vetto-studio` entry. Read the entry's shared rules first.

Understand, agree, cost, make, check, edit, remember. Talk to the person in their language; prompts, briefs and
files in English.

One folder per job: `studio/<yyyymmdd>-<slug>/` in your work folder (`src/`, `study/`, `brief.md`, `NOTES.md`, then
each step's own files).

## 0. The clip

- A link: `yt-dlp -o 'JOB/src/source.%(ext)s' --write-info-json LINK` (or `studio.py new LINK`).
  An original file beats a platform download: TikTok and IG recompress, and the shot-type verdicts get weaker.
- Free checks with ffprobe: length, size, fps, `color_transfer` (`arib-std-b67` or `smpte2084` = HDR: convert to
  bt709 before any model, Kling refuses HDR), sound or not, watermarks (where, static or moving, on the face or not).

## 1. Read it (free, local, nothing leaves your machine)

1. **video-study**: `python3 <video-study skill dir>/scripts/study.py JOB/src/source.mp4 --out JOB/study`.
   The edit in numbers: cuts per second, punch-ins, flashes, grade, palette, music and beat sync, loudness, sound
   hits, and a storyboard of one still per shot. Look at the storyboard.
2. **Shot by shot, by eye**: `studio.py look JOB` gives a contact sheet and key frames. For every shot write: filmed,
   AI, animation, screen recording or still; who acts and how (the emotion, its strength, face and body second by
   second); voice, music and sound; how we would remake it.
3. If the reference is a trend or a format rather than a look, read it with the trend source of `ad-ladder` too
   (`references/sources/trend-jacking.md` there: shell, slots, whether the brand fits inside the mechanic).

Read it in parts: **style** (look, pace, grade), **layout** (framing, where text sits), **copy** (hook, words on
screen, lines), **strategy** (why it works for its audience, what not to copy one to one).

## 2. Say what you understood (gate 1, free)

Nothing is generated until the person sees it was understood. Short and plain:

- what the video is: shots and seconds, who is in it and what they feel, sound, the edit, why it works;
- what we keep and what changes (person, brand, product, place, language, offer), for which account and audience;
- what comes out: length, 9:16 (plus 4:5 if asked), how many versions;
- what we already have and reuse: the brand's characters, props, approved refs, past yes and no (`studio.py assets`);
- 2-3 ways to do it, the obvious one first and why the others move away from it (`antialgorithm`). Remix and
  originality over a copy.

Wait until they say it is right. Then the route.

## 3. Pick the route, per shot

| The shot in the reference | What we want | Route | Model, rough cost |
|---|---|---|---|
| a scene or object to rebuild in our world | new pictures or a clip after it, with our cast and props | route A (`references/photo.md`): `studio.py image`, then `studio.py video --first` | nano-banana 0.15/picture, Seedance mini 0.09/s |
| a real person in a 3-10 s clip, with their consent | the brand's own character, or an invented person, in their place, same moves | `studio.py swap` (Kling V3 Omni on Replicate) with 1-4 refs of the character | ≈ 0.17 USD/s (pro), 3 s minimum |
| an animated short | our story animated | pictures in one look (`image`), then `video --first` per shot | 0.15/picture + Seedance 0.09-0.15/s |
| a talking-head edit | our own filming, cut that way | your own editor, using the numbers from video-study | free |
| shots of several kinds | a mix | one route per shot, assembled in your editor | the sum |

How to choose:
- **Photoreal people: Kling.** Seedance refuses real faces. **Animation: Seedance.** When unsure which model is best,
  the same shot on 2 models and the person picks; quality first, never a weaker model to save money (still show the
  cost).
- **One person per video.** Never cut between two different people in one ad.
- AI-only content often does badly for a brand: offer a version with real or remixed footage when it fits.

## 4. Prepare the inputs (free)

- Pieces of 3-10 s; one person; the first frame not wider than the source's (a wider frame always gives a wider video).
- SDR bt709; tiled watermarks cleaned before Kling (temporal median + `delogo`); a watermark on the face = pick another clip.
- **The face in physical words, beat by beat** ("mouth wide open, brows high, no frown at 1.0-3.5 s"), not only the
  emotion's name; a list of expressions to avoid.
- Animation: a STYLE block reused everywhere, a character sheet per hero (hands shown), a location sheet, a storyboard.
- Lines in plain words a listener gets the first time; transcribe every generated line before paying for video.
- No source song in anything posted: library music, or the brand's own. A reference song only in a local test, named so.

## 5. Cost and yes (gate 2)

Per paid step: the estimate (what, which model, seconds or pictures, USD), the yes, then the call, on your own key.
With a brand in Vetto: `vetto_spend_check` before, `vetto_cost` after (`studio.py --brand` does both). A yes covers
that step only.

## 6. Make it

- Pictures and clips: `studio.py image / video ... --go` after the yes.
- A swap on a real clip: `studio.py swap JOB --video CLIP --ref face.jpg --ref waist.jpg --prompt "..." --go`, the
  riskiest 5 s first.

## 7. Check before anyone sees it (free)

The three faults that show up most, and the guard for each:

| Fault | Where it comes from | Guard |
|---|---|---|
| Emotion drifts (amazed turns worried) | Kling copies and amplifies the source's brow moves | compare source and result frame by frame at the same seconds; fix, cheapest first: trim the beat, physical face words, a keyframe at the drift second |
| Broken hands | the video model copies the first frame's hands, and they break mid-motion | say in every picture and motion prompt that hands stay whole and still; check 3 frames per shot after |
| Faces too real in an animation, style sliding into 3D | text-to-video and long shots drift | image-to-video from a picture in the look, the face rule in every prompt; short shots |

Always: no source watermark in any frame, one person, the voice transcribed, the length right.

## 8. Edit and export

In your own editor: captions, sounds, music from a licensed library, export. 9:16 first; 4:5 and a story cut when
asked. Show the result with the check's findings and the cost.

## 9. Remember

Every yes and no with its reason (the job's `NOTES.md`, `studio.py pick`, `vetto_decide` for a brand in Vetto), the
cost, and the lesson in one line. The next job starts from these.

## What must be true on your machine

- Keys in `~/.vetto/config.env`: Cloudflare (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`) for pictures and video,
  Replicate (`REPLICATE_API_TOKEN`) for a swap. Never in the chat, a file you share, or the repository.
- ffmpeg, yt-dlp, Python 3 with Pillow (and numpy for video-study).
- Replicate: keep more than 5 USD of credit (under it, one request at a time; at 0 a 402 that is not billed).
