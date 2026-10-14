---
name: nav-decisions
description: State and reasoning of the Vetto main menu and phone menu work (Oct 2026): which links, the 1024 px breakpoint, open follow-ups, and what needs Dumitru's yes
metadata:
  type: project
---

**Superseded on 8 Oct 2026 by Option B's menu (#97, open):** five places Now · Radar · Ideas · Posting · Brand brain, "+ Create", ⌘K, Tests in the account menu, and a bottom tab bar under 1024 px (the menu button and sheet are gone). Details in [[option-b-build]]. The history below explains why the old bar looked as it did; "no count on the bar" still stands (no Now badge until a real count exists).

On 6 Oct 2026, HQ asked for two PRs; both merged and went live 7 Oct 12:45 (Dumitru's yes, one restart):
- **#66, phone menu:** the menu button had no script, so on a phone the menu never opened.
- **#67, main menu:** Radar, Content units, Brand brain, Tests. Sprints, Gates, Learnings and Drops sit in a click-to-open "Tests" menu (a `<details>`, so touch and keyboard reach it). No count on the bar. Everyone's button is "Save a video".

On 7 Oct 2026, **#80** (merged, live 7 Oct 21:08): the bar follows the flow in order: Radar, Content units, To post today (`/to-post`), Downloads (`/downloads`), Brand brain, Tests (vetto-publish's request).
- Six links need about 1000 px, so the menu button and its sheet take over **under 1024 px** (was 860; `app.js` matchMedia follows). On a tablet the sheet is a 360 px right-hand panel. Between 1024 and 1180 px the account shows its avatar only. Link gap is `clamp(16px, 1.6vw, 26px)`; `.topbar` has a 16 px column gap.
- The worst case for fit is the demo chip being on (adds ~76 px); the live app may not show it.
- Rode along: `.table-wrap, .tbl { position: relative }` (an `.sr-only` in a `<th>` pushed phone pages sideways) and `[id] { scroll-margin-top: bar-h + 16px }` (anchors landed under the sticky bar).

**Why:** the team works in the content flow; the month is judged on downloads, so posting and downloads deserve top-level links. A visible menu change needs Dumitru's yes.

**How to apply:**
- Any further top-level link will not fit at 1024 px without dropping something: measure at 1024/1180/1280 with the demo chip on before adding one.
- Build parallel PRs from main so they merge either way; check on a throwaway branch with both merged.
- Follow-ups still open: the "Save a video" CTA on a phone is 36 px; Radar summaries wrap one word per line at 375 px; Home still leads with the sprint (vetto-flow's part); "Design system" in Alina's account menu.
- Related: [[look-picker]], [[preview-verification-tips]].
