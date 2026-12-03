---
name: video-clone
description: The one road from a reference video to our own video, realistic UGC or animation. It reads the clip (video-study for the edit's numbers, rea-video shot by shot for how each shot was made, who acts and with what emotion), says in plain Romanian what it understood and waits for a yes, picks the route per shot (new person, Frank Mey, studio rebuild, phone screen, cartoon, AI look, a named film style, our own filming plus edit), prepares the inputs, shows the cost, makes it through the right skill, checks it with numbers and a critic, and edits it in the video engine. Use whenever Dumitru, Alina or anyone sends a TikTok, Reel or video file and wants one like it, e.g. "clonează video-ul", "fă unul la fel", "același video pentru FeedMe", "reverse engineering și refă-l", "vreau un UGC ca ăsta", "o animație ca asta", "remake după clipul ăsta", "clone this video", or asks which video skill to use. Not for an edit-only question ("cum e editat", use video-study) or a still picture (vetto-studio).
---

# Video clone

Understand, agree, cost, make, check, edit, remember. Every video skill we have is a step of this road; this skill
decides which ones run and in what order, so nobody has to remember five folders. Talk to the team in plain Romanian;
prompts, briefs and files in English.

One folder per job: `creative/studio/<yyyymmdd>-<slug>/` in the main checkout (`src/`, `study/`, `rea/`, `brief.md`,
`NOTES.md`, then each route's own files).

## 0. The clip

- A link: `yt-dlp -o 'JOB/src/source.%(ext)s' --write-info-json LINK` (or `vetto-studio`'s `studio.py new LINK`).
  An original file beats a platform download: TikTok and IG recompress, and the shot-type verdicts get weaker.
- Free checks with ffprobe: length, size, fps, `color_transfer` (`arib-std-b67` or `smpte2084` = HDR: convert to
  bt709 before any model, Kling refuses HDR), sound or not, watermarks (where, static or moving, on the face or not).

## 1. Read it (free, local, nothing leaves the Mac)

Run both; they answer different questions.

1. **video-study**: `python3 ~/.claude/skills/video-study/scripts/study.py JOB/src/source.mp4 --out JOB/study`.
   The edit in numbers: cuts per second, punch-ins, flashes, grade, palette, music and beat sync, loudness, sound
   hits, and a storyboard of one still per shot. Look at the storyboard.
2. **rea-video** (skill `rea-video`, command `rea-video`; no VLM key on purpose, you are the eyes):
   `rea-video survey SRC -o JOB/rea` (answer its picture tasks until `done`), `rea-video decompose SRC -o JOB/rea
   --lang en`, `rea-video review JOB/rea`, fill `review_answers.json` (every shot: label, **performance** with the
   emotion, intensity, face and body at each second; top-level `cast` and `story`), `rea-video apply-review JOB/rea`,
   then read `JOB/rea/VIDEO.md` and `video/timeline.md`. Per shot it tells: filmed, AI, animation, screen, still;
   what acts and how; voice, music and sound sources; a remake route per shot.
3. If the reference is a trend or a format rather than a look, read it with `trend-jacking` too (shell, slots,
   whether the brand fits inside the mechanic).

Read it in parts, the team's rule: **style** (look, pace, grade), **layout** (framing, where text sits), **copy**
(hook, words on screen, lines), **strategy** (why it works for its audience, what not to copy one to one).

## 2. Say what you understood (gate 1, free)

Before any paid step (Dumitru, 1 Dec 2026: nothing is generated until he sees it was understood). Short, plain
Romanian:

- what the video is: shots and seconds, who is in it and what they feel, sound, the edit, why it works;
- what we keep and what changes (person, brand, product, place, language, offer), for which account and audience;
- what comes out: length, 9:16 (plus 4:5 if asked), how many versions;
- what we already have and reuse: Frank Mey, Fred May, props, approved refs, the team's past yes and no
  (`creative/studio/*/NOTES.md`, the taste log);
- 2-3 ways to do it, the obvious one first and why the others move away from it (`antialgorithm`). Remix and
  originality over a copy.

Wait until they say it is right. Then the route.

## 3. Pick the route, per shot

| The shot in the reference | What we want | Route | Model, rough cost |
|---|---|---|---|
| a real person reacting or talking, 3-10 s | the same clip, an invented new person | `new-person-remake` | nano-banana frame 0.15 + Kling V3 Omni 0.168/s ≈ 1 USD for 5 s |
| a real person | Frank Mey in their place | `character-swap` | Kling V3 Omni ≈ 0.17/s |
| a scene or object to rebuild in our world | new pictures or a clip after it, with our cast and props | `vetto-studio` | nano-banana 0.15/picture, Seedance or Kling for motion |
| someone using a phone | our app on that phone | `phone-screen-swap` | keying free; finger fix paid |
| an animated short | our story animated | video engine, **Cartoon** | GPT Image + Seedance 2.5; a 24 s test ≈ 14 USD |
| a talking reel redrawn in an illustrated look | the same words in a look | video engine, **Redo in a look** (65 looks) | 0.15/picture + Seedance mini 0.09/s |
| one of the 4 AI-film styles (live-action-legend, painted-song, amber-parable, own-story) | that style, **only when named** | `editing-beast/styles/<id>/REPRO.md` | 7-13 USD per plan |
| a talking-head edit | our own filming, cut that way | video engine styles; `engine/learn.py` learns a new one | free |
| shots of several kinds | a mix | one route per shot, assembled in the engine | the sum |

How to choose:
- **Photoreal people: Kling.** Seedance refuses real faces (12 of 13 frames refused on 26 Nov). **Animation:
  Seedance 2.5.** When unsure which model is best, the same shot on 2-3 top models and the team picks; quality first,
  never a weaker model to save money (still show the cost).
- **One person per video.** Never cut between two different people in one ad.
- AI-only content did badly for FeedMe (12 Oct 2026): offer a version with real or remixed footage when it fits.

## 4. Prepare the inputs (free)

- Pieces of 3-10 s; one person; the first frame not wider than the source's (a wider frame always gives a wider video).
- SDR bt709; tiled watermarks cleaned before Kling (temporal median + `delogo`); a watermark on the face = pick another clip.
- **The face in physical words, beat by beat**, from rea's `performance` ("mouth wide open, brows high, no frown at
  1.0-3.5 s"), not only the emotion's name; an `expression_avoid` list.
- Animation: a STYLE block reused everywhere, a character sheet per hero (hands shown), a location sheet, a storyboard.
- Lines in plain words a listener gets the first time; transcribe every generated line before paying for video.
- No source song in anything posted: library music, or the team's own. A reference song only in a local test, named so.

## 5. Cost and yes (gate 2)

Per paid step: the estimate (what, which model, seconds or pictures, USD), the yes, then the call. With a brand in
Vetto: `vetto_spend_check` before, `vetto_cost` after. A yes covers that step only.

## 6. Make it

- New person: `~/.claude/skills/new-person-remake/scripts/new_person.py go JOB --source CLIP` then `--yes frame`,
  `--yes video` (see that skill).
- Frank: the `character-swap` skill (Kling route).
- Studio rebuild: `vetto-studio` (`studio.py`, `--go --brand`).
- Cartoon, Redo in a look, AI video from an idea: the video engine (`preview_start` "vetto-video-engine", port 8771),
  every paid button shows its cost first.
- Named film style: follow its `STYLE.md` and `REPRO.md` in the engine's `editing-beast/styles/<id>/`.

## 7. Check before anyone sees it (free)

The three faults every test so far had, and the guard for each:

| Fault | Where it came from | Guard |
|---|---|---|
| Emotion drifts (amazed turns worried) | Kling copies and amplifies the source's brow moves | `new_person.py` checks: `emotion-pairs.jpg` and face numbers (`expression` in `numbers.json`; `new_person.py expr SRC RESULT` for any clip). Fix, cheapest first: trim the beat, physical face words, a keyframe at the drift second |
| Broken hands | the video model copies the first frame's hands, and they break mid-motion | the hand rule in every picture and motion prompt (`engine/guards.py`); storyboard frames checked by Claude before any video ("Check the frames with Claude (free)"); 3 frames per shot in the after-check |
| Faces too real in an animation, style sliding into 3D | text-to-video and long shots drift | image-to-video from a picture in the look, the face rule in every prompt, the same after-check; short shots |

Then the critic (the `studio-critic` agent) reads the check folder. Always: no source watermark in any frame, one
person, the voice transcribed, the length right.

## 8. Edit and export

In the video engine: captions, sounds, music from the library, export (its `qa.py` runs after every export).
9:16 first; 4:5 and a story cut when asked. Show the result with the critic's findings and the cost.

## 9. Remember

Every yes and no with its reason (the job's `NOTES.md`, the studio taste log, `vetto_decide` for a brand in Vetto),
the cost, and the lesson in one line. The next job starts from these.

## Where things are and what must be true (Dumitru's Mac)

- Keys only in `engine/.env` of the main checkout `~/Downloads/ViralManager` (Cloudflare, Replicate, Anthropic);
  the video engine copies them into its own `.secrets.json` (`tools/set_cloudflare_keys.py`).
- Video engine: `~/Projects/vetto-video-engine` (Alina's, branch `claude/engine-fixes`, backup in the private repo
  `hornyshepard/vetto-video-engine-work`), port 8771, `VETTO_FFMPEG=/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg`.
- New person: `~/Projects/new-person-remake`. rea-video: `ViralManager/external/rea-video` (command `rea-video` in
  `~/.local/bin`). Hypit worker: `production/hypit`.
- Replicate: keep more than 5 USD of credit (under it, one request at a time; at 0 a 402 that is not billed).
- Not here yet: Pexels and GIPHY keys (stock clips and GIFs in the engine); meme voice sounds (copyrighted, local
  tests only).
