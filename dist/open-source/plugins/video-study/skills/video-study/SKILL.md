---
name: video-study
description: Reverse-engineer how a short video is edited before copying its style - pace (cuts per second), punch-ins, flashes, colour grade, palette, music and beat sync, loudness, sound hits - with a number behind every claim and a storyboard of one still per shot. Use whenever someone brings a short video file (a reel, an ad, a clip they made or have the rights to study) and asks how it is made, e.g. "analyse this video", "how is this edited", "what pace does it have", "reverse engineer this clip", "I want this style", "why does this video work", or before teaching an editor or a template a new style.
---

# Video study (reverse engineering a reference)

Measure first, then say what the video does. Every claim carries its number; what is only a guess is called a guess.
The idea comes from JuneYaooo/rea-video (Apache-2.0); the code is original.
Free, local: nothing leaves the machine.

## Needs

- ffmpeg (`brew install ffmpeg`, or set `FFMPEG_BIN` to an ffmpeg binary), Python 3 with numpy, scipy and Pillow
  (`python3 -m pip install numpy scipy pillow`).
- A video file on disk. The person brings the file: this skill does not download from TikTok, Instagram, YouTube or
  any other site. If they only have a link, ask them for the file (their own export, a screen recording they may
  make, or a file they have the rights to use).

## Run

    python3 scripts/study.py VIDEO [VIDEO ...] [--out DIR]

It writes `studies/<name>/` in the folder it runs in (or in `--out`):

- `study.json`: every measurement
- `STUDY.md`: the same in plain words, with the numbers to copy into a style (pace, punch_in, lufs)
- `storyboard.jpg`: one still per shot with its time. Look at it (it shows captions and fonts, which the numbers do not).

## Read it in parts (style, layout, copy, strategy)

1. **Style**: pace, grade, palette, flashes, punch-ins (from STUDY.md).
2. **Layout**: framing and where text sits (from the storyboard).
3. **Copy**: the hook and the words on screen (from the storyboard; the transcript if there is speech).
4. **Strategy**: why it works for its audience; what to keep and what not to copy one to one.

Then propose 2-3 ways to use it (the `antialgorithm` skill, if installed: say the obvious one first, then move away
from it with a reason). Originality and remix over a copy: take the editing moves, not someone else's footage, music
or people. One person per video. Any paid remake (AI video, stock, an editor's time) gets a cost estimate and the
person's yes first.

## For a whole look

When the reference is a visual style rather than an edit, describe the look in the same four parts and name the
nearest look you already use; a new look needs a few reference pictures and the person's yes before it becomes a
preset. Save the study and the decision locally, next to the video.
