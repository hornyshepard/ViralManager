---
videomd: 1
name: source-720-sdr
description: 'A woman checks and rubs her bloated stomach with a pained frown: a relatable gut-health symptom. Made with (inferred): live action 100%'
source:
  file: source-720-sdr.mp4
  sha256: 6343733267b0f8ac88692a712e63f89f3a387e9be379af7554773c4fddbb5bc6
  duration: 5.0
  size: 720x1280
  fps: 30.0
  aspect: '9:16'
shots: 1
lang: en
made_mix:
  live_action: 1.0
confidence: 0.779
readers:
- tools
- agent
open_questions: 1
generator:
  name: rea-video
  version: 0.1.0
---

# source-720-sdr.mp4

**Verdict** (inferred): Mixed production: live action 100%; overlays: static sticker (composited in code / an editor); real material used: live footage (5.0s); references to prepare for the remake: logo / brand reference (1 shots); audio: voice; packaging: stickers / GIFs ×1
**What it says**: A woman checks and rubs her bloated stomach with a pained frown: a relatable gut-health symptom.
**Narrative**: #01 grab attention
**Made with** (inferred, by duration): live action 100%
**Remake**: live action 1 shot → 1 scene, 1 camera setup
**Real material to collect**: 1 shots (100% of the duration), list in `video/remake.md`

## Next steps

- Remake: Capsule Cinema does the generation, assembly and checks. `rea-video remake <this dir>` hands over to it, does what can be done automatically and keeps the original elsewhere; `remake/status.md` says per shot what is left. Add incoming clips to `remake/mine.json` and run it again

## Open questions

- No AI listened to the soundtrack (the review covered the picture only): real voice versus TTS is inferred from the waveform; the effects were found on the separ…

## Map

Read this page first; for detail, open only the file you need. Each line is `path | ~tokens | what is in it · when to read it`; paths are relative to this directory.

```videomd-map
video/timeline.md | 258 | Timeline: one line per shot · what a stretch says, which shots need review, how a shot was made
video/content.md | 148 | Content and structure · what it says, the narrative line, structure, the script
video/cast.md | 261 | Cast, scenes and props · reference images for characters, first-frame prompts
video/sound.md | 166 | Sound · voice, music, sound effects, beats and sources
video/rhythm.md | 125 | Rhythm and key frames · when cuts and transitions happen, shot lengths, the change curve, key frames of each shot
video/look.md | 1042 | Camera, lighting and editing · for filmed shots: framing, camera, lighting, kit
video/packaging.md | 248 | Packaging · subtitles, styled text, stickers, picture-in-picture: timing and style
video/remake.md | 893 | Remake plan · generation units, shoots, code builds, real material to collect, acting and emotion
video/shots/*.md | 864 | Per-shot detail, tokens per file on average · checking one shot: what is seen, the inference and its basis, prompts, frames
breakdown.json | 9136 | Full raw data · for programs; a model rarely needs it
shots/ | - | contact sheet, first and last frame of each shot · checking by eye
storyboard.jpg | - | storyboard of the whole video · the whole video at a glance
stems/ | - | voice, music and effects stems · listening, remaking the sound
packaging/ | - | subtitle files, packaging timeline, sticker frames · remaking subtitles and packaging
audio.png | - | waveform and beat chart · seeing the rhythm
```

## How to read

- One shot per line: `#<n> start-end (s) | key value | …`. A key ending in `~` is the tools' inference; keys without it are visible on screen or measured directly.
- `story` job in the story and the point · `seen` what is on screen · `act` acting (emotion, strength, face) · `camera` camera move · `overlay` overlays · `made~` how it was made (inferred) · `material~` where the material came from (inferred) · `remake` remake route · `flag` needs a second look
- Full detail for a shot is in `video/shots/<n>.md` (e.g. `video/shots/07.md`).
- What is “seen” can be checked against the frames; what is “inferred” is the tools' and image readers' judgement, with the basis in each shot file. When they disagree, trust the frames.
