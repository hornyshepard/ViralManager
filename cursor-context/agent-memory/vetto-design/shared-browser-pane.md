---
name: shared-browser-pane
description: The Browser pane is shared by parallel Vetto agents; always pass tabId of your own tab or you drive another agent's preview
metadata:
  type: feedback
---

Always pass `tabId` (your own tab, e.g. the `seed` tab from your `preview_start`) to every Browser-pane call: navigate, computer, find, javascript_tool, resize_window.

**Why:** on 6 Oct 2026, with vetto-publish and vetto-flow previewing at the same time, the fronted tab switched to another agent's preview (port 8830). A call without `tabId` navigated and resized their tab. I had to go back and reset its viewport.

**How to apply:**
- Before the first unscoped action, and again whenever a result's "Tab Context" shows an origin that is not your port, check with `tabs_context`.
- If you touched another agent's tab, restore it: navigate "back", then `resize_window` preset desktop on that tab.
- Related: [[isolated-worktree-limits]].
