---
videomd: 1
name: source-720-sdr
description: 'A young woman cries quietly into her hand in her room: a raw, private low point. Made with (inferred): live action 100%'
source:
  file: source-720-sdr.mp4
  sha256: 3de99d80b7de6489bc0035df5d170c71e38987f54f234445a8909b870efba6d0
  duration: 5.0
  size: 720x1280
  fps: 30.0
  aspect: '9:16'
shots: 1
lang: en
made_mix:
  live_action: 1.0
confidence: 0.708
readers:
- tools
- agent
open_questions: 0
generator:
  name: rea-video
  version: 0.1.0
---

# source-720-sdr.mp4

**Verdict** (inferred): Mixed production: live action 100%; overlays: static graphics, static sticker (composited in code / an editor); real material used: live footage (5.0s); references to prepare for the remake: logo / brand reference (1 shots); packaging: stickers / GIFs ×3
**What it says**: A young woman cries quietly into her hand in her room: a raw, private low point.
**Narrative**: #01 grab attention
**Made with** (inferred, by duration): live action 100%
**Remake**: live action 1 shot → 1 scene, 1 camera setup
**Real material to collect**: 1 shots (100% of the duration), list in `video/remake.md`

## Next steps

- Remake: Capsule Cinema does the generation, assembly and checks. `rea-video remake <this dir>` hands over to it, does what can be done automatically and keeps the original elsewhere; `remake/status.md` says per shot what is left. Add incoming clips to `remake/mine.json` and run it again

## Open questions

- None

## Map

Read this page first; for detail, open only the file you need. Each line is `path | ~tokens | what is in it · when to read it`; paths are relative to this directory.

```videomd-map
video/timeline.md | 260 | Timeline: one line per shot · what a stretch says, which shots need review, how a shot was made
video/content.md | 145 | Content and structure · what it says, the narrative line, structure, the script
video/cast.md | 285 | Cast, scenes and props · reference images for characters, first-frame prompts
video/sound.md | 18 | Sound · voice, music, sound effects, beats and sources
video/rhythm.md | 131 | Rhythm and key frames · when cuts and transitions happen, shot lengths, the change curve, key frames of each shot
video/look.md | 1004 | Camera, lighting and editing · for filmed shots: framing, camera, lighting, kit
video/packaging.md | 330 | Packaging · subtitles, styled text, stickers, picture-in-picture: timing and style
video/remake.md | 863 | Remake plan · generation units, shoots, code builds, real material to collect, acting and emotion
video/shots/*.md | 890 | Per-shot detail, tokens per file on average · checking one shot: what is seen, the inference and its basis, prompts, frames
breakdown.json | 8162 | Full raw data · for programs; a model rarely needs it
shots/ | - | contact sheet, first and last frame of each shot · checking by eye
storyboard.jpg | - | storyboard of the whole video · the whole video at a glance
packaging/ | - | subtitle files, packaging timeline, sticker frames · remaking subtitles and packaging
```

## How to read

- One shot per line: `#<n> start-end (s) | key value | …`. A key ending in `~` is the tools' inference; keys without it are visible on screen or measured directly.
- `story` job in the story and the point · `seen` what is on screen · `act` acting (emotion, strength, face) · `camera` camera move · `overlay` overlays · `made~` how it was made (inferred) · `material~` where the material came from (inferred) · `remake` remake route · `flag` needs a second look
- Full detail for a shot is in `video/shots/<n>.md` (e.g. `video/shots/07.md`).
- What is “seen” can be checked against the frames; what is “inferred” is the tools' and image readers' judgement, with the basis in each shot file. When they disagree, trust the frames.
