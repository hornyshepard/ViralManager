# reverse-brand-identity

Turns the public material and files of a brand you work for into a brand book (look and voice), proven by a blind test.

## Install

In Claude Code, after adding the marketplace (see the README at the top of this repository):

```
/plugin install reverse-brand-identity@vetto-open
```

Or copy `skills/reverse-brand-identity/` into `~/.claude/skills/`.

Reverse-engineers the identity of an existing brand you work for (your own, your employer's or a client's) from its
site, its public material and the files it gives you: fonts, colours, layouts, templates and logo, and/or its voice and
tone. Every rule has a measured value and evidence, and the book only counts when a fresh judge agent cannot tell
rebuilt pieces from the real ones.

- **Ask it:** "Make a brand book of our brand from our site and the 80 post exports in `brand-files/`: look and voice."
- **Needs:** the brand's site and files (post exports, ads, PDFs); Python 3 with numpy and Pillow; Node 18+ with
  `playwright-core`; macOS for the OCR of text in pictures. Free apart from Claude tokens (it runs 10-13 agents).
- **Does not:** scrape social networks or download other people's posts; log in to any account; copy a brand you do not
  work for; download fonts from unofficial sites; generate pictures or post anything; analyse video.

## Licence

MIT, see `LICENSE`. Generated from the team's source by a script; do not edit by hand.
