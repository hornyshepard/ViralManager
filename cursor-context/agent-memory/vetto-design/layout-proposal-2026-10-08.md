---
name: layout-proposal-2026-10-08
description: Layout, text and navigation proposal of 8 Oct 2026 (mockups for Now, Units, Brand brain, Patterns), its measured numbers, 8 principles, library verdicts and the open questions
metadata:
  type: project
---

On 8 Oct 2026 Dumitru said the platform has "far too much text" and is "hard to navigate"; he wants it easier, tidier, more human. HQ asked vetto-design for a proposal only (no code, no PR): audit, principles, mockups, plan, questions. vetto-brand did the words in parallel (TEXT: vetto-brand markers in the mockups).

**Numbers (live copy, 4aee7ae, desktop → phone screens):** Brand brain 23 → 45 (4,416 words + 2,006 in 67 fields; 54% of the suggestion text repeats the entry: 845 of 1,571 words); Units 3.6 → 10 (79 tags, 0 images, 26 of 37 old saves with 0 pieces); Home 2.1 → 2.9; Radar save #72 13 → 24; Patterns: 24 controls before the first number. Mockups measured with the same script: Now 146 words (from 314), Units 218 (from 1,151), Patterns 9 controls before data.

**Principles proposed:** one idea per title; summary first, full text on open; a change shown as a diff; picture instead of description; one thing asks for attention; numbers with 1-3 word labels, explanation under "i"; every row ends in an action; read first, edit on demand.

**Navigation proposal:** 5 places (Now · Radar · Units · Posting · Brand brain) + "+ Create" + ⌘K; Radar 4 tabs (Download → + Create, it clashes with "Downloads"; iOS Shortcut → account menu); Patterns "Group by" + one Filters button; Brand brain 8 groups instead of 35 anchors; phone bottom tab bar (needs Dumitru's yes).

**Library verdicts:** Skiper UI terms forbid copying (only personal use) → take nothing. Watermelon: good ideas, weak a11y (clickable divs, no aria, no reduced motion) → port behaviour only. Motion `layoutId`/layout-projection effects cannot be ported 1:1 → View Transitions. All others MIT, ported as small plain JS/CSS.

**Why:** the D1-D3 plan already had the pieces; this pass makes text volume and navigation the priority and gives HQ a first visible step (Units with pictures).

**How to apply:** if Dumitru approves, build in order Units → Brand brain (with vetto-brand) → Now (with vetto-flow, vetto-publish) → navigation → fx kit. Re-measure with the same audit script (kept in the mockups folder as zz-audit.js). Mockups lived in the session scratchpad `vetto-design/mockups/`; HQ was asked to copy them to `.claude/board/propunere-2026-10-08/design/`. Related: [[ui-audit-2026-10-07]], [[nav-decisions]], [[mockup-tooling]].
