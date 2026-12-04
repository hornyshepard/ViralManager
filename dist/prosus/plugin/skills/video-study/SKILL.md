---
name: video-study
description: Reverse-engineer how a short video is edited before copying its style - pace (cuts per second), punch-ins, flashes, colour grade, palette, music and beat sync, loudness, sound hits - with a number behind every claim and a storyboard of one still per shot. Use whenever someone sends a TikTok, Reel or video file and asks how it is made, e.g. "analizează video-ul ăsta", "cum e editat", "ce ritm are", "fă reverse engineering la clip", "vreau stilul ăsta", "ce face video-ul ăsta să meargă", or before remaking a reference in the studio.
---

# Video study (reverse engineering a reference)

Measure first, then say what the video does. Every claim carries its number; what is only a guess is called a guess.
The idea comes from JuneYaooo/rea-video (Apache-2.0); the code is Vetto's own (18 Nov 2026).
Free, local: nothing leaves the machine.

## Needs

- ffmpeg (`brew install ffmpeg`, or set `VETTO_FFMPEG`), Python 3 with numpy and Pillow
  (`python3 -m pip install numpy pillow`, or point `VETTO_PYTHON` in `~/.vetto/config.env` at a venv that has them).
- A link (TikTok, IG) is downloaded first with yt-dlp, or with the `vetto-studio` skill's `studio.py new LINK`.

## Run

    python3 scripts/study.py VIDEO [VIDEO ...] [--out DIR]

`scripts/` is next to this file. It writes `studies/<name>/` in the folder it runs in (run it from your work folder,
`VETTO_HOME` or `~/Vetto`):

- `study.json`: every measurement
- `STUDY.md`: the same in plain words, with the numbers to copy into a style (pace, punch_in, lufs)
- `storyboard.jpg`: one still per shot with its time. Look at it (it shows captions and fonts, which the numbers do not).

## Read it in parts (style, layout, copy, strategy)

1. **Style**: pace, grade, palette, flashes, punch-ins (from STUDY.md).
2. **Layout**: framing and where text sits (from the storyboard).
3. **Copy**: the hook and the words on screen (from the storyboard; the transcript if there is speech).
4. **Strategy**: why it works for its audience; what to keep and what not to copy one to one.

Then propose 2-3 ways to use it (the `antialgorithm` skill: say the obvious one first, then move away from it with a
reason). Originality and remix over a copy. One person per video. Paid remakes go through the `vetto-studio` skill, on
your own provider key, with the estimate and a yes first.

