# Skills folded in on 3 Dec 2026

Dumitru said yes (3 Dec 2026) to two entries: `ad-ladder` for ideas (step 4) and `vetto-studio` for production
(step 5). The skills below were folded into them. Each folder here keeps the original SKILL.md, unchanged; the
references, scripts and examples moved with git (`git log --follow` shows where).

| Archived | Now | Where its files went |
|---|---|---|
| `video-clone` | `vetto-studio`, route B | `vetto-studio/references/video-from-reference.md` |
| `vetto-content-method` | `vetto-studio`, route C | `vetto-studio/references/from-brief.md`; the method stays in `method/` |
| `website-from-brief` | `vetto-studio`, route D | `vetto-studio/references/page.md`, `examples/`, `scripts/build_static_generic.py` |
| `trend-jacking` | `ad-ladder`, source "a trend" | `ad-ladder/references/sources/trend-jacking.md`, `references/trend-jacking/`, `scripts/trend-jacking/` |
| `story-placement` | `ad-ladder`, source "a story" | `ad-ladder/references/sources/story-placement.md`, `references/story-placement/`, `scripts/story-placement/` |
| `feedme-creative` | `ad-ladder`, craft notes | `ad-ladder/references/craft-notes.md`; the notes stay in `creative/` (the engine reads them) |

Work folders: trend jacks and story placements now go to `creative/ideas/<YYYY-MM-DD>-<brand>/` (before:
`creative/trend-jacks/`, `creative/story-placements/`).

The agent `vetto-studio` (same name as the skill) was archived to `~/.claude/agents-archive/2026-12-03/`.

To bring one back: move its SKILL.md to `.agents/skills/<name>/` and `git mv` its files back from the places above.
