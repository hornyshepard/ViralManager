---
name: preview-verification-tips
description: Practical limits of the Browser pane when checking Vetto previews (iframes blocked, rAF frozen, no zoom crop, cookies lost) and the workarounds that worked
metadata:
  type: reference
---

Learned on 7 Oct 2026 while checking #80 and #81 on the 8860 preview:
- **No iframes:** the engine sends `X-Frame-Options: DENY`, so measuring a page at many widths inside iframes fails (`contentDocument` is null). Resize the tab per width (`resize_window` with width/height), navigate, then measure with one `javascript_tool` call; batch several widths in one `browser_batch`.
- **`requestAnimationFrame` never fires while the pane is hidden:** a script that awaits rAF times out after 45 s. Measure synchronously.
- **`zoom` with a region is not supported** (returns the full screenshot, scaled to the ~800 px pane). To inspect small details, put `transform: scale(1.6); transform-origin: 0 0` on the element (layout and container queries do not change), screenshot, then clear the style.
- **The session cookie can vanish** between batches (the page lands on `/login`). Set it again with `document.cookie = 'vetto-design=…; path=/; max-age=86400'` (signed by `cookie.mjs`, see [[preview-login]]).
- A tool click on a `ref` scrolls the element into view first, so the page's scroll changes; that is the tool, not the page.
- **Shortcut tests:** `computer` `key` with "4", "cmd+z", "Tab", "ArrowRight", "Return" all reach the page's keydown handlers.
- **Real media in a preview:** the scratch DB alone shows black players. Copy `engine/data/uploads/` and `engine/data/radar/` (≈130 MB) plus `winning-ads.json` into the scratch data dir; the pages then show the real videos and slides.
- **Scrolling for screenshots:** the app sets `scroll-behavior: smooth` on `html:focus-within`, so set `document.documentElement.style.scrollBehavior='auto'` and use `scrollTo({behavior:'instant'})`. A screenshot right after a big scroll can come back blank or half-painted: wait 1 s first.
- **Counting visible controls:** Chrome reports a size for content inside a closed `<details>`; exclude `e.closest('details:not([open]) > :not(summary)')` or the counts are inflated (the carousel page read 341 buttons instead of ~65).
- **Pending states without paying:** set a status to `pending` in the scratch DB (e.g. `radar_items.chat_status`), screenshot, then set it back.
- Width under 768 also emulates a touch phone: `(pointer: coarse)` is true, so the coarse-pointer CSS rules apply.
- Related: [[shared-browser-pane]], [[isolated-worktree-limits]].
