---
name: frontend-architecture
description: Engine front-end options analysed 7 Oct 2026 (vanilla+, React islands, SPA); the traps to check before adding Tailwind/React islands or a build step
metadata:
  type: project
---

On 7 Oct 2026 I recommended: phase 0 compression + immutable cache (mine), phase 1 vanilla (morph `data-live` regions instead of `location.reload()`, View Transitions, `motion` vanilla `animate`), phase 2 React islands after 31 Oct (first: ⌘K palette, lazy, ≤ 110 KB gz), never a full SPA in October. Decision is Dumitru's; check the board/DECIZII before acting.

Traps that are not obvious from one file:
- Tailwind v4 emits utilities inside `@layer`; our `public/style.css` is unlayered, and unlayered rules beat every layer. Put theme/style/units/library CSS in `@layer app` (order `theme, app, utilities`) before the first island, no preflight, `@source` only the islands folder.
- `style.css` has global element rules (button min-height, `label` as flex column, `details > summary::before`): they style island internals too. Islands should use our `.button` classes; copied shadcn looks get restyled anyway (Spectrum buttons, no black accents).
- The auto-refresh does a full reload: it would wipe island state. Any morph must skip `[data-island]` roots.
- `package-lock.json` changes conflict between parallel PRs: new packages only through one small deps PR from me, merged first.
- A React/Vite/Tailwind toolchain makes each worktree's `npm ci` roughly 150-250 MB instead of 5.5 MB; with ~26 worktrees, the cleanup becomes a disk issue.
- 43 of 62 test files assert on rendered HTML: islands must keep a server-rendered fallback inside the root so those contracts stay testable with node:test.

**Why:** the release and test machinery I own breaks first if a build step or CSS layers arrive without these steps.
**How to apply:** when someone opens a PR adding Vite/Tailwind/React, or proposes changing the refresh, check these points before the merge. See [[release-checks]] for the release side.
