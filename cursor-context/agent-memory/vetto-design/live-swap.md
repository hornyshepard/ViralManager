---
name: live-swap
description: How public/fx/swap.js (PR #86, D0 part A, 8 Oct 2026) keeps Vetto pages live without reloads; its contract, the traps found while building it, and how to test it in the hidden Browser pane
metadata:
  type: project
---

PR #86 (open 8 Oct 2026, not merged; part B #89 is stacked on it: glass toast, Spectrum ticks, plainError/errorPage/appErrors, working()): `public/fx/swap.js` replaces the old 2-6 s `location.reload()` loop on the 16 pages with `page(…, { refresh })`. Own code (no idiomorph: no third-party download), ~320 lines. Contract: `data-keep`, `data-fx` (script-made nodes, skipped), `form[data-swap]` + any form in `[data-look-picker]` sent in the background, `VettoSwap.prepare(fn)` (shape a fetched page like the scripts shaped the live one), `added(fn)`, events `vetto:swapped` / `vetto:live`.

**Why:** D0 "no page reloads itself while Vetto works"; Dumitru approved D0 on 7 Oct.

**Traps found (keep in mind for any DOM merge here):**
- DOM clobbering: forms have fields named `id`, `target`, `action`; read `getAttribute('id')`, never `form.id/target/action`.
- A class or attribute a script sets (parts form `hidden`/`disabled`, `.ck` tick wrapper, shimmer) flips back on every merge unless the same script shapes the fetched doc first (prepare). Test: merging an unchanged page must change 0 nodes.
- Server class strings with trailing spaces (`"r-thumb "`) made fake mutations: compare `classList`, not the attribute string.
- List rows shift into their neighbour unless matched by key (first `a[href]`, else first named value) and removed rows are dropped before matching.
- A re-rendered file keeps its URL, so a kept `<video>` would show the old file: on "work done", paused videos at 0 are `load()`ed. Asked vetto-production for `?v=mtime`.
- **`view-transition-name` makes a backdrop root** (like `backdrop-filter`, `filter`, opacity < 1): naming `.header` at rest killed the bar's `::before` glass and the sheet/menus' blur, so text showed through on scroll (Dumitru caught it on HQ's preview, 8 Oct). Fix in #86 `b909449`: name only while a transition runs (`html.vt`, set by an inline head script on `pageswap`/`pagereveal`, cleared on `finished` and on bfcache `pageshow`), bar opaque while named; a test forbids `view-transition-name` outside `html.vt`. The hidden Browser pane skips real View Transitions: test the handler with a fake event that has a `viewTransition.finished` promise.
- Do not add attributes to markup another agent's test matches with a regex (font-kit.test.js matches the look-bg form exactly): use a selector in my own file instead.

**How to apply / test:** the Browser pane is hidden, so `document.hidden` is true and the loop waits; in a test, `Object.defineProperty(document,'hidden',{get:()=>false})` + dispatch `visibilitychange`. Count changes with a MutationObserver and `takeRecords()` before `disconnect()` (disconnect drops queued records: a false "0"). Fake a job with a status set to `pending` in the scratch DB (radar_items.chat_status). Related: [[preview-verification-tips]], [[isolated-worktree-limits]].
