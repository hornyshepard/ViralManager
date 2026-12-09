# antialgorithm in Vetto

Upstream: https://github.com/mankidev/antialgorithm, commit a6392c0 (MIT, see LICENSE). Installed 25 Nov 2026 for the
Vetto agents and skills (brand-design, vetto-studio, and any agent making a creative choice; the vetto-studio agent
that once read it was archived on 3 Dec 2026, its rules now in the vetto-studio skill). SKILL.md, visuals.md and
the scripts are kept as they came, so an update is a plain copy; everything Vetto-specific lives in this file.

Read this before SKILL.md. Where the two disagree, this file wins, and the team's rules (AGENTS.md, DESIGN.md,
`.claude/board/REGULI.md`, `DECIZII.md`, the team memory) win over both.

## What it is for here

The pieces Vetto makes for a brand: ad creatives, banners, statics, carousels, landing pages, hooks, captions, concepts,
campaign ideas, names. Use it when a choice is left open: the angle, the layout, the picture, the method, the hook.

Not for:
- **Vetto's own interface.** DESIGN.md sets it (calm grey paper, white cards, ink, one Spectrum thread) and `npm test`
  guards it. The "Interfaces" section of visuals.md does not apply to Vetto's screens, unless Dumitru asks for one
  piece outside the system, and then say that you lifted the rule for that piece only.
- Choices the team already made, the brand book's fixed facts, code, specs, commit messages, PR text.

## Fixed, never "the default to escape"

- **A brand's own codes.** The brand's own ground colour, ink, accent and fonts, when its book sets them, are the brand,
  not a cliché (a worked example: FeedMe's cream ground, in `brand-design/examples/feedme.md`). SKILL.md's "cream, beige or off-white ground" warning does not apply to a brand whose book sets cream.
  On a Branded piece, move only inside what is still open (layout, picture, angle, copy).
- **The native look.** About 90% of organic content uses native TikTok or Instagram text on purpose (it reads as a
  person posting). Do not swap native captions for a "more designed" font to look less average. Apply the skill to the
  idea, the hook and the picture, not to the caption style.
- **No logo, no face, no BLOB** unless Dumitru or Alina ask for it. Never redraw or let AI redraw the brand's face.
- **Characters.** Frank Mey and Fred May come only from the approved refs (`creative/persona/approved-refs.json`). A seed's
  region or method never changes their face, hair or clothes.
- **No invented visual identity.** For a new brand, Vetto uses what it found or what was uploaded.
- **No invented facts.** Prices, vouchers, numbers, offers and claims come from the brand (in Vetto: the brand's offer facts and its approved stages). A made-up detail in a draft is marked as made up.

## How options are shown

- 3 options, different in kind. One may be the safe one: label it "safe". Never only safe ones.
- Under each option, one line: "The usual pick here is X. This goes to Y because <a fact about this brand, audience,
  past results or the reference>." A reason from taste in general is not a reason.
- One recommendation with its reason. The team decides and can veto ([[humans-decide-veto]]).
- Remix, not copy: a reference's structure may stay, the subject becomes ours.

## Before choosing: read what the team already said

- `creative/studio/taste.jsonl` (every yes/no with the reason) and the Taste log in the app. A past "no" beats a seed and
  beats this skill: never bring back a move the team said no to.
- Precedents, not rules: what worked once is a precedent, not a template. That is the same idea as SKILL.md's
  "the escape becomes a default".

## Scripts

Run them in the team's Vetto folder (`VETTO_HOME`; on Dumitru's Mac the main checkout
`/Users/dumitrubabara/Downloads/ViralManager`; the Vetto MCP has no tool that runs them) with a shared history next to the taste
log, so every agent sees the same seeds and moves:

```
export ANTIALGORITHM_HISTORY=creative/studio/antialgorithm-history.jsonl
python3 .agents/skills/antialgorithm/scripts/seed.py visual --keep "color=colors taken from the subject's material"
python3 .agents/skills/antialgorithm/scripts/moves.py
python3 .agents/skills/antialgorithm/scripts/moves.py add "<brand>: banner: receipt printer method, order list as the headline"
```

- `seed.py`: only when the brief is thin. Keep the brand's fixed axes with `--keep`. For a Branded piece, never let the
  seed's colour axis replace the brand's colours. Keep the region where the brand's audience lives (for example
  `--keep "region=<the brand's market>"`); a random region (Oaxaca, say) is only for a joke the team asked for.
- `moves.py add`: name the move with the brand and the kind of piece first ("<brand>: carousel: ..."), never the
  content of the post.
- `check.py file.svg`: text off the edge, covered, low contrast, too small. Uses `rsvg-convert` (librsvg, installed with
  Homebrew on 25 Nov 2026). Run it with `PYTHONWARNINGS=ignore::RuntimeWarning`: numpy 2 on this Mac prints harmless
  "divide by zero in matmul" lines; the result is right (tested: a bad piece got all 4 faults flagged). Exit code 1 means
  problems. Put the background colour as a `<rect>` inside the SVG, or contrast is measured on white and black. Then look
  at `full.png` and `small.png` yourself: the script checks text, not taste.
  Two traps found on 25 Nov (test briefs, `creative/studio/figma-artworks/test-briefs/build.py` has `safe_width`):
  - Pass `--width` so that a quarter of the long side times width/W is a whole number (1080×1350: `--width 2160`;
    1080×1920 and 1200×628: their own width). Otherwise the text-only render lands half a pixel off and every text
    reads "covered 5-20%". Keep piece heights a multiple of 4.
  - librsvg on the Mac draws with system fonts (Helvetica), not Lilita One, Onest or Courier Prime. Edges and overlaps
    are still right; widths are not. Measure widths with the real font files (`engine/public/fonts`, fontTools).
  - For a landing page or any interface use `--min-text 0.6`.
- `rough.py`: only for hand-made methods (print, paint, stamps, ink). Never on a brand's logo, a character or a photo.

Talk to the team in Romanian; the pieces and the files in English (or the brand's market language when the team says so).
