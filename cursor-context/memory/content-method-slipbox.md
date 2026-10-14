---
name: content-method-slipbox
description: "method/ slip-box of production craft (164 notes, 12 playbooks, 16 templates, checker, skill) built 12 Oct 2026; PR 124; 16 paid tests wait for funds"
metadata:
  node_type: memory
  type: project
  originSessionId: a7a72f7f-4e8f-4210-bd65-f44052a14fbf
  modified: 2026-10-11T22:54:22.055Z
---

On 12 Oct 2026 Dumitru sent 6 tutorial transcripts, 4 skills, the Delivery package and two repos (DaanKieft/ai-influencer, LearnPrompt/awesome-seedance) and asked for the most defined method to generate, adapt and create any content (photo/video/animated, short/long, viral/generic), Zettelkasten allowed.

Built `method/` at the repo root (not in `creative/`: `engine/lib/playbook.js` reads all of `creative/` and `creative.test.js` is strict there). 164 notes with status (converged / one source / contested / ours / dated), 12 playbooks P01-P12, 16 templates, 12 source notes, `tools/check-prompt.mjs` and `lint-notes.mjs` with 13 tests, skill `.agents/skills/vetto-content-method`, `GHID-RO.md` for Alina, COVERAGE, TESTS (16 experiments), ENGINE-MAP. PR #124 (branch `vetto-flow/content-method`), opened, not merged: vetto-ops merges.

**Why:** the team wants one clear method; sources contradict each other in about 10 places, so notes are starting points and TESTS.md settles them (precedents, not rules).

**How to apply:**
- The 16 paid tests wait: on 12 Oct Dumitru said no money yet, he tops up the account on 13 Oct. Most important: test 08 (does Seedance 2.0 Mini speak a quoted line with matching lips), then 10, 03, 01, 09. Ask for a yes and show the estimate first.
- Our provider limits shape every playbook: 4-12 s per request, 480/720p, 4 reference images, no ref audio/video.
- Gaps: PROOF/QUEST letters, the Cinema Director V3 and other mentioned skills, Google Docs and blog prompts were not provided; only 3 of 14 delivered images were viewed.
- After merge, a line in engine/README.md ("production craft lives in method/") is left to vetto-ops.
Related: [[precedents-not-rules]], [[adapt-by-parts]], [[generation-provider-cloudflare]], [[human-crafted-native-look]].
