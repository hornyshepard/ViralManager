# video-study

Measures how a short video is edited (pace, punch-ins, grade, music, beat sync) and draws its storyboard, with a number behind every claim.

## Install

In Claude Code, after adding the marketplace (see the README at the top of this repository):

```
/plugin install video-study@vetto-open
```

Or copy `skills/video-study/` into `~/.claude/skills/`.

Measures how a short video is edited before you copy its style: cuts per second, punch-ins, flashes, colour grade,
palette, loudness, music tempo and beat sync, likely sound hits, with a number behind every claim and one still per
shot on a storyboard.

- **Ask it:** "Here is `reference.mp4`. How is it edited, and what would I need to copy its pace?"
- **Needs:** a video file on your disk; ffmpeg; Python 3 with numpy, scipy and Pillow.
- **Does not:** download videos from TikTok, Instagram, YouTube or any site (you bring the file); read captions or fonts
  with OCR (look at the storyboard); transcribe speech; make the remake.

## Licence

MIT, see `LICENSE`. Generated from the team's source by a script; do not edit by hand.
