# Skills archived on 3 Dec 2026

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

## Skills clean-up, part 2 (routers and archives, later on 3 Dec 2026)

Dumitru's decisions on the skills audit (`research/calls/prosus-nv-15/decizii-curatenie-skilluri.md`). Small skills
become chapters of a bigger skill with a clear name; the old names stay in the new description so the same words
still load it.

- `feedme-creative/`: archived on his word ("Archive"). FeedMe-only; the generic parts (slip-box by task, the output
  shapes the engine reads, the Spyglass capture, the rules) were copied first to
  `.agents/skills/ad-ladder/examples/feedme-creative-notes.md`. The slip-box `creative/` is not moved: the engine
  reads it.
- `website-from-brief/`: "needs improving, not a priority now". Reopened in phase 6. Its two worked pages
  (`examples/mareel.html`, `examples/sixteen.html`) are kept here with it.
- `reverse-visual-identity/` and `reverse-copy-identity/`: merged into `reverse-brand-identity` (router: look, words or
  both). Their SKILL.md texts are its chapters `reference/look.md` and `reference/words.md`, unchanged apart from
  paths; agents went to `agents/look/` and `agents/words/`, scripts to one `scripts/` folder.
- `brand-design-filter/` and `aesthetic-lab/`: merged into `brand-design`. The eight gates are its SKILL.md, made
  generic (FeedMe notes in `examples/feedme.md`); aesthetic-lab is the Gate 3 chapter `reference/aesthetic-lab.md`
  with its scripts in `scripts/`. The CARI library stays in `research/cari/`. `design-doomscroll` stays a separate
  skill (his word: an independent design-research system that feeds the design skills).
