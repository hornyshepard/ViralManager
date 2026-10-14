---
name: option-b-build
description: Option B built into the app on 8 Oct 2026 as a 4-PR stack (#96 system, #97 menu, #101 Patterns, #105 components); the contracts other agents build on (tokens, --dock/.dock-bar, info/chip/stepBar/undoToast, /search.json) and what was left to others
metadata:
  type: project
---

Dumitru approved Option B ("perfect", then "implement it fast", 8 Oct 2026). Built the same day, no merge, nothing live:
- **#96 PR A (base main):** B's tokens in `theme.css` (`--t-12…--t-40`, `--g1…--g8`, `--r` 12 / `--r-sm` 8 / pill, `--data`, `--selected`, `--ring-selected`, `--focus-ring` indigo); old `--fs-*`/`--s*` names kept as aliases on the same scale (`--s3` 12→16, `--s5` 20→24). Cards get a hairline ring; buttons 14/500, 40 px (44 touch); ticks/working dot/chosen = indigo; avatar = initial on grey; skip link; `th, td {position: relative}`.
- **#97 PR B:** menu Now `/` · Radar · Ideas `/units` · Posting `/to-post` · Brand brain; "+ Create" (Save a video, Drop footage `/footage`, Download a video) as `<details class="menu">`; ⌘K = native `<dialog id="cmdk">` + `public/fx/cmdk.js` + `GET /search.json` (saves → `/units/:id`, pieces → `/productions/:id`); Tests + iOS Shortcut in the account menu; under 1024 px a bottom `.tabbar` (review #2: no width without a menu). Bottom system: `--dock`, `--float-bottom`, `.dock-bar[data-dock=next|select]` (a selection hides Next).
- **#101 PR C:** Patterns HTML moved to `routes/patterns-view.js` (mine); `routes/radar.js` handler keeps the data code; `lib/anatomy.js` got display-only `GROUPS` + `shown(k)`. Radar tabs: Saves · Patterns · Feelings · Accounts.
- **#105 PR D:** `info()`, `chip()`, `stepBar()` (class `.stepbar`; `.steps` is Home's checklist!), `undoToast()` + `public/fx/undo.js`; /design shows the system.

**Why:** HQ wave plan: vetto-flow builds Ideas/idea/Now, vetto-publish Posting on accounts, vetto-brand Brand brain, all on these tokens and components.

**How to apply:** when reviewing their PRs, check they use `--t-*`/`--g*`, `chip()`, `.dock-bar`, `info()`, no Spectrum outside primary/nav line, chosen = `--selected`. Left open: no Now badge (Dumitru's "no count on the bar" from #67 vs B's badge; needs a real count from vetto-flow); "Content units"/"Home" words inside pages (vetto-flow); `.chips a` "All" is 41 px wide on a phone; vetto-fx.js still has dead hover-preview (#dd) code. Related: [[option-b-2026-10-08]], [[nav-decisions]], [[pr-screenshots-branch]].
