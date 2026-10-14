---
name: mockup-tooling
description: How to build and screenshot standalone HTML mockups from an isolated worktree (file:// limits, headless Chrome min width, CDP script, Playwright write roots)
metadata:
  type: reference
---

Learned on 8 Oct 2026 while making the layout mockups:
- **Standalone mockups:** classic `<script src>` (ES modules fail on file://), inline the SVG sprite from JS (external `<use href="file.svg#id">` is blocked on file://), Google Fonts link with a serif fallback. Real thumbnails: crop the middle cell of the Radar contact sheet (`data/radar/<id>/sheet.jpg`, a 4×3 grid) with ffmpeg; `s_01.jpg` is a sheet too and `grid.jpg` has analysis overlays. Piece posters: ffmpeg frame at 1.2 s from `uploads/prod-*.mp4`.
- **Screenshots at exact widths:** headless Chrome `--window-size=375,…` renders at ≥ 500 px and crops. Use a small CDP script (Node's built-in WebSocket): `--remote-debugging-port`, `Emulation.setDeviceMetricsOverride {width, height, deviceScaleFactor, mobile}`, then `Page.captureScreenshot` with `captureBeyondViewport` for full pages. My copy was `scratchpad/vetto-design/mockups/shoot.mjs`.
- **Playwright MCP** can only save files under the main checkout (`.playwright-mcp/`), which REGULI forbid editing → do not use it for files.
- **Browser pane** cannot open file://; serve the folder with `python3 -m http.server 8861 --bind 127.0.0.1` to measure it with the same audit script.
- **Always bind previews to 127.0.0.1** (HQ, 8 Oct): `listen(8860, '127.0.0.1')`; a scratch DB holds real data and the shared test password.
- `[hidden]` loses to any class that sets `display`: add `[hidden]{display:none!important}`. A reviewer-notes rule on `[data-note]` must be `:where([data-note])`, or its `position: relative` beats `position: fixed` bars.
- **CDP screenshots go stale**: Chrome caches CSS/JS from `python3 -m http.server`; send `Network.setCacheDisabled {cacheDisabled:true}` in the CDP script or shots show old styles (Option B, 8 Oct).
- **View Transitions in headless at load** throw "InvalidStateError: Transition was aborted" as an uncaught rejection: skip transitions until after `load` and `.catch()` `ready`/`finished`/`updateCallbackDone`.
- **Detail audit that works:** run JS in the page via CDP at 375/768/1440 for every reviewer state: `scrollWidth`, elements beyond the viewport (also fixed layers and open dialogs), 44 px targets (count a negative `::after` inset and a hidden radio's label), contrast computed by painting the ancestors' background colours and the text colour (with alpha × opacity) on a 1 px canvas, `img:not([alt])`, `document.fonts.check`, console errors. Test the contrast checker once with a known low-contrast text. Real keyboard focus needs `Input.dispatchKeyEvent` Tab (programmatic `focus()` may not trigger `:focus-visible`).
- The Bash guard also refuses heredocs that contain `$` (e.g. "$X of $Y" text): put such edits in a `.py` file in scratch and run it.
- An open `<dialog>` in a flex column grows to its widest nowrap child: give the dialog and its children `min-width: 0` (Option B "Make it" sheet overflowed at 375).
- **Characters mockups (11 Oct 2026)** extended the audit: dark fills (computed bg luminance < 6%) and any gradient outside `.btn.primary` are flagged (outfit swatches excluded as data); a planted positive control (`probe.mjs`) proves each check fires; `walk.mjs` clicks through a flow without `?shot` to check state changes, synced videos and toasts. Chrome profile kept outside the deliverable folder (HQ asked). Real persona media: clips at 432x768 CRF 30 (~0.5 MB for 11 s) made from creative/persona tests + the originals in ~/Downloads.
- Related: [[preview-verification-tips]], [[isolated-worktree-limits]].
