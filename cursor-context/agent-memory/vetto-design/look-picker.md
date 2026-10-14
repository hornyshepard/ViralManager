---
name: look-picker
description: The text-look picker (production plan step 1.8, UI side, PR #81, Oct 2026): API contract with vetto-production, the proposed shortcut map, design choices and what is left for integration
metadata:
  type: project
---

On 7 Oct 2026 Dumitru asked for the generic TikTok and Instagram fonts with **a shortcut per font**, so pieces feel hand-made (90/10 rule). HQ split it: vetto-production builds the registry (`lib/text-looks.js`), `POST /productions/:id/look` with `{look, target}` and `public/fonts.css`; vetto-design builds the picker. PR **#81** (merged, live 7 Oct 21:08 with production's #82, which calls lookBar on the video, carousel and static pages) has the UI; it was built on a fixture on `/design` ("Text looks", `POST /design/look`, in-memory per user).

Contract (as built):
- `lookBar({ looks, current, action, target, title, where })` in `lib/html.js`; entries `{id, label, group, key, font{family,weight,style}, fill, stroke{color,width}, box{color,opacity,radius}, shadow{color,x,y,blur}, glow, upper}`, sizes in video px (~72 px words). Also accepts today's object-by-id `LOOKS` (paint under `beat`).
- Preview refresh: elements with `data-look-preview` + `id` are swapped from the server's redirect answer; `vetto-refresh` on the answer means poll until done. Per-text bars go in a `data-look-scope` wrapper.
- `fonts.css` is linked only if the file exists (no 404 before production's PR).

Proposed key map (production owns `key`): TikTok digits 1 Classic, 2 Typewriter, 3 Handwriting, 4 Neon, 5 Serif (6-9 free for backgrounds/presets); Instagram initials C Classic, O Modern, G Signature, E Editor, P Poster, B Bubble, D Deco, Q Squeeze, T Typewriter, S Strong, M Meme, A Elegant, R Directional, L Literature; Brand 0.

Design choices: chip = the name in its look on a dim stage cut from the flow art (a still from a video), light stage for dark text without a box; chosen = ink ring with a white gap, focus ring further out and focus follows a key's choice; Brand last at 60% opacity; container query < 600 px = one sideways row; toast is a light glass pill bottom-right (phone: full width) with Undo and Cmd/Ctrl+Z.

**Why:** native-looking text is the month's quality lever; the picker must be one click or one key, never a page jump.

**How to apply:**
- When production's registry lands, check that their `key`s match the map or update the PR text; tell them to version media URLs (`?v=mtime`) so a swapped preview is not cached.
- After both merge, review production's calls on the production, carousel and static pages (UI review is my job).
- Open idea: per-beat bars repeat 15+ chips; a compact per-text variant may be needed once real pages use it.
- Related: [[nav-decisions]], [[preview-verification-tips]].
