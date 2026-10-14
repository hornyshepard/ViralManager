---
name: method-checks
description: PR #126 (12 Oct 2026) free pre-pay hints linked to method/notes; what they found in real shot lists and the credit leaks still open
metadata:
  type: project
---

PR #126 adds `lib/method-checks.js` (hints with `note: '<id>'` from method/notes), `GET /api/method/note/:id`, a "why"
popover (reuses `.tip`, no CSS) and a "Before you pay" list at both pay steps, never blocking. #124 (method/) was already
merged into main when I started, so the branch came from main.

**Why:** Dumitru: a wrong use of the platform burns credits; catch it free, before any paid call.

What the survey of the 13 real shot lists (scratch DB copy) showed, 12 Oct:
- 7 of 13 pay for seconds cut away (shots under 4 s billed 4 s); #4: 24 s billed for 10 s of picture, ~$1.26 of $2.16.
- 5 name the phone/camera as an object; "propped phone on the nightstand" is the real trap, "holding the phone" is often
  a real prop (watch for noise at the Friday review).
- Our own `compose()` camera line says "handheld phone" / "phone propped on a surface": the engine itself names the
  device as an object (untested; a TESTS.md candidate, prompt change needs the snapshot updated deliberately).
- `end_state` never reaches the clip prompt (only the next first frame), so a closing state must be in `prompt`.
- Claude client (`lib/claude/client.js`) retries a fetch that timed out: the request may already be billed (small $).
- 480p draft not offered; `generatedSource` already takes `resolution`; needs a published 480p rate in RATES first.

**How to apply:** when a hint is noisy, tune the regex in method-checks.js, never the prompts; propose a "join short
shots" step or a shot-list prompt tweak (min 4 s) as the cheapest money fix, with vetto-lead. Related: [[swap-cuts]].
