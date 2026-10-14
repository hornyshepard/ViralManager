---
name: phase0-learnings
description: What Phase 0 (7 Oct 2026) found - #25 refusal cause and what its two tries really paid, retry re-pays every output, layout problems on real pieces, loudness of old exports
metadata:
  type: project
---

- **#25 refusal cause:** a no-person shot took frame 1 (with Lena) as a "world" reference ("same people and clothes") and read the previous shot's end state naming Lena; the first frame could contain a face, sent to Seedance without `first-frame-person-reference`, refused as PrivacyInformation. The Cloudflare Provider routes person-flagged frames to ByteDance's virtual-avatar route, which accepts generated faces. Fix in PR #74: no person frames/end-states for no-person shots, `personFlag()` guard, realism warning when a shot names someone without a locked person.
- **"Seen from a phone held in one hand"** in the still prompt drew the phone/frame into pictures; now "the phone itself is not in the picture".
- **Layout problems seen on real pieces** (pre-flight, PR #75): #25 hook repeated 4x + as a layer, 3 paid shots fully under GIF cut-ins, layers in TikTok's header/bottom/buttons; #22 beats over the face in the reaction photo; #21 words over the M2 card; #18 beats over the face in the photo. Default "top" layer placement moved from 7% to 11% (TikTok header).
- **Meme lettering:** originals like #21 "Event of life" use condensed meme faces; v1 only auto-detects the Impact case (caps + outline). The adaptation chat (vetto-flow) should set `font: "meme"`; request open.
- **#25 money (checked 7 Oct from Hypit results/execution.jsonl):** try 1 (5 Oct) paid 4 Nano frames ($0.56), shot 1 timed out (maybe $0.36). Try 2 (6 Oct) paid 4 frames again ($0.56, nothing reused) + 3 Seedance clips of 4 s ($1.08) = ~$1.64; shot 4 refused at input (likely unbilled). The ledger counts each failed try at its full estimate ($2 + $2), so it over-counts. The 3 clips were fully under the Kylie GIF anyway. A retry re-paid every Output; PR #85 (8 Oct, two steps) records paid outputs and reuses them (see [[hypit-reuse]]). Its face check on #25's real frames flags picture 4 ("no person in the shot"), the exact cause of the refusal.
- **#25 decision (Dumitru, 7 Oct):** not redone as it was; no celebrity GIF, no layers over paid shots. Proposal: the team films the selfie walk ($0), one TikTok Classic caption held, no end card; fallback re-cut of the 2 paid clips ($0).
- **Loudness:** old exports (#7, #11-13, 4:5/1:1) measured about -25 LUFS; loudnorm with TP -1.5 lands them at about -14.8, so "settled" is within 1 LU. `scripts/relevel.js --apply` waits for Dumitru's yes after merge.

**Why:** these are the defects behind "so AI" and wasted builds; the scorecard counts paid builds wasted (target 0).
**How to apply:** check these first when a paid build fails or a piece looks off; the two-step build (step 1.5) will let the pre-flight see faces in generated stills. Related: [[free-local-verification]], [[feedback-defaults-not-rules]].
