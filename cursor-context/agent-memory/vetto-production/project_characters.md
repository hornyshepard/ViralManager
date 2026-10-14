---
name: project-characters
description: Our AI characters Fred May (PS2) and Frank Mey (realistic) in the engine - PRs #117/#118 (11 Oct 2026), what is approved, why swaps call Cloudflare directly, provider limits, costs, open decisions
metadata:
  type: project
---

Built 11 Oct 2026 for Dumitru's ask "send a video + prompt, get the video with our character", $0, no merge:
- **#117 (step 1):** `lib/characters.js` reads `system/characters/<id>/character.json` (vetto-brand, #116); only `approved: true` refs reach a model. "with Frank Mey" in the plan chat/remix casts him (lock member with `character`), refs in every Nano frame within the **3-reference limit** (BLOB sheet, his refs, frame 1). `/characters` page. Byte-identical prompts without a character (proof: 13/13 live shot lists via scratch `proof.mjs` importing main vs branch).
- **#118 (step 2):** `lib/character-swap.js` + `/characters/put`, `/characters/swaps/<id>`. Routes: Pruna animate (anchor first, two yeses) / replace, Seedance mini reference_video (parts ≤10 s), Nano for photos.

**Why the swap calls Cloudflare from the engine, not Hypit:** the Hypit Provider has no Pruna and no reference video, and the temporary video URL is the engine's own (`PUBLIC_BASE_URL/swap-tmp/<32hex>.mp4`). Revisit if the Provider gains them.

**State on 11 Oct, evening:** both approved by Dumitru with all references (#116 `88563f3`: Fred 13, Frank 14), roles face/full/waist/sheet + turnaround, head, height, hands, nails, details, emotions, emotions-body. `modelRefs` sends by default only face, full, waist, sheet (turnaround/head if room), never hands/emotions etc. unless `extra`; an unknown role is "other", never sent. HQ merges #116 → #117 → #118 live. Open with Dumitru: a cap for characters ($30 production cap meanwhile), the rule for other creators' videos (STARE §4 #2), the ~$3 paid test of step 3.

**Limits learned:** Cloudflare Nano ≤3 refs; Seedance 4-12 whole s, ≤4 refs, `reference_video` only as an https URL, refuses real people (PrivacyInformation); Pruna inline ≤~6.5 MB, 720p (1080p gave black bars). Rates: Nano $0.14, Pruna $0.03/s, Seedance mini with video $0.182/s.

**How to apply:** proposed step-3 test (~$2.85): Fred May PS2 on a 10 s own clip via animate ($0.44), Fred on a 10 s game clip via Seedance ($1.82), Frank on a 15 s own clip ($0.59); needs the public tunnel up. Related: [[phase0-learnings]], [[free-local-verification]].
