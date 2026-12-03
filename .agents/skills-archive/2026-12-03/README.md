# Skills archived on 3 Dec 2026

Moved here, not deleted. Nothing here is loaded as a skill.

## Research (step 2)

Moved here, not deleted: Dumitru decides later what to delete. Research became exactly two directions (VETTO.md, step 2
Research); these skills were merged into them. Nothing here is loaded as a skill.

- `market-research/` (was on main): replaced by `research-market-brand` (competitors, sheets, voice, demand, openings,
  the save into the research stage) and its output feeds `audience-profile`.
- `reverse-engineer-marketing/` (PR 273, branch `claude/rem-skill-audience`, never merged): part 1 (REM scan, playbook,
  ownership check, store reviews with `fetch_reviews.py`) went to `research-market-brand`; part 2 (segments and avatars
  from the brand's own posts, ads and reviews, aimed vs showed up) went to `research-culture-audience`
  (`references/brand-audience.md`).
- `audience-avatars/` (PR 274, branch `claude/audience-avatars-skill`, plus the newer untracked copy of 3 Dec 15:07 in
  the main checkout, which is the one kept here): replaced by `research-culture-audience` (all references and scripts
  moved there; `fetch_posts.mjs` now merges both copies).

## Ideas (step 4) and production (step 5)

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
