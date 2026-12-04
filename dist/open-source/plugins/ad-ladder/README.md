# ad-ladder

Plans ads and posts on a six-rung awareness ladder (TOFU, MOFU, BOFU), so every idea gets a rung, a code and a brief.

## Install

In Claude Code, after adding the marketplace (see the README at the top of this repository):

```
/plugin install ad-ladder@vetto-open
```

Or copy `skills/ad-ladder/` into `~/.claude/skills/`.

The one entry to ad and content ideas for any brand: six rungs (from "no problem yet" to "buying") over TOFU, MOFU and
BOFU, with 26 ideas, 11 formats, 11 static compositions, 6 video structures and 6 copy kits. Every idea gets a code
(`R1 · I07 · F01 · C01 · K1`) and a brief, whether it starts from a plan, a trend (trend jacking), a story with the
product inside (story placement) or your own idea. A copy check flags overlong text, AI tells and offers on the wrong
rung.

- **Ask it:** "Plan a batch of six ads for our oat-milk brand, one per rung, with hooks and briefs."
- **Needs:** Python 3 (standard library). The brand's real facts: the skill leaves a slot empty rather than invent an
  offer, a number or a claim. Optional: ffmpeg, Pillow and Whisper for the video helpers.
- **Does not:** make the ads (it writes briefs); find trends for you on social networks or download posts; include any
  real brand's ads as examples (the worked examples use three invented brands); pay for anything.

## Licence

MIT, see `LICENSE`. Generated from the team's source by a script; do not edit by hand.
