---
name: persona-realistic-twin
description: "Photorealistic twin of the pink-buzzcut PS2 persona (8 Oct 2026): v1 portrait + squat approved as is, dusty-rose hair accepted; local recolour looked fake"
metadata:
  node_type: memory
  type: project
  originSessionId: 71231b42-8be7-4349-bfc0-08c60d264b5f
  modified: 2026-10-08T09:49:31.836Z
---

On 8 Oct 2026 Dumitru asked for the pink-buzzcut persona ([[persona-ps2-airbrush-style]]) "1:1 but super super realistic". He approved 2 images (~0.30 USD).

Made with `creative/persona/gen-real.mjs` (nano-banana-pro via Cloudflare, [[generation-provider-cloudflare]]): `pink-hair-man-real-v1a.jpg` = portrait from v5, `-v1b.jpg` = squat from `pic2b-raw` with v1a as the face reference, so both show the same real man. Manifest: `pink-hair-man-real-v1.manifest.json`. Recorded in `character.json` under `realistic_twin`.

**Approved as is (8 Oct):** Dumitru said v1 is fine; the dusty-rose hair (not the neon pink of the PS2 version) "looks natural". Other known differences he accepted: greyer jacket, higher hairline, light stubble, washed black jeans.

Lesson: a local hue/saturation recolour of the hair looked fake at full size (hard edges, flat colour). Do not use it on real photos; ask the model for an edit instead.

**How to apply:** for new realistic photos, attach `pink-hair-man-real-v1a.jpg` as the face reference and keep the dusty-rose hair; do not push it back to neon unless he asks. The `--hair` mode in gen-real.mjs exists but is not needed.

**Update 8 Oct 2026, more:** he asked for the hand-on-head pose and a realistic version of the character sheet. `node gen-real.mjs v1 --more` made `pink-hair-man-real-v1c.jpg` (green, from pic2a-raw + real v1a/v1b; came out mirrored vs pic2a) and `character-sheet-real-v1.jpg` (16:9 4K, layout from character-sheet-raw, real hands with fingers, 6 expressions, no text; heads frontal and slightly wider). About 0.40 USD; total for the realistic twin about 0.70 USD. Approved as is ("perfect"), mirrored pose kept.

**Video swap, 8 Oct 2026:** Dumitru asked to put the realistic man in place of the woman in `~/Downloads/IMG_8359.mov` (20.7 s, 4K vertical, no audio, person at 1.2-19.5 s) without changing anything else, in HIS outfit. Script: `creative/persona/swap-video.py` (Seedance). Seedance refused the real person in the video. Proposed next: Wan 2.2 Animate replace via fal.ai (~1.50 USD for the whole clip at 720p); waiting for him to create a fal.ai key and put it in engine/.env.

**Frame swap instead, 8 Oct 2026:** he then asked for one still from that video with the man swapped in. Chosen moment 5.7 s (arms crossed, unimpressed). `creative/persona/swap-frame.py` (nano-banana, ~0.15 USD/try, 2 tries) + free local `composite-frame.py` (original 4K frame kept outside the person) + `patch-zone.py` (invented bottles replaced with the real counter seen at 11.0 s). Result: `creative/persona/video/frame-5.7s-swap-v2-final.jpg`, approved ("perfect"); then he asked for no painted nails (the model copies her manicure): fixed locally with `fix-nails.py`. Check hands and nails on every swap. Lessons: never describe the camera position ("from inside the fridge") or the model draws it; ask for the same size, place and dim exposure as the person replaced; the model invents objects where hair hid the background, so restore the background from other frames of the same video.

**Skill, 8 Oct 2026:** Dumitru asked for a skill so future swaps follow the same steps: `~/.claude/skills/character-swap/` (SKILL.md, scripts frames/swap_frame/composite_frame/patch_zone/fix_nails, worked example). Rebuilt the fridge frame with it (alignment 0.991). Then he asked to remake the whole video "99.999999% identical" with our avatar and personality: options are Wan 2.2 Animate replace via fal.ai (1:1 motion, needs FAL_KEY) or a Seedance remake from swapped key frames (no new account, motion not 1:1).

**Remake test, 8 Oct 2026:** he chose the key-frame remake, emotions 1:1 like hers. Key frame 10.0 s (pesto jar) made with `swap_frame.py --scene-ref frame-5.7s-swap-v2-final.jpg` (without it he came out studio-bright). Seedance 2.0 first/last frame, 4 s at 720p, `use_virtual_avatar`, `camera_fixed`: `creative/persona/video/remake-s2-test.mp4` works (same face, room, light; arms uncross, reaches, jar, pout); took 266 s. Spent ~0.90 USD on the test. Plan for the rest: key frames at ~1.8, 14.8, 18.3 s, clips between them, original dark start/end kept, ~3 USD more; waiting for his go.

**Whole-video swap works, 8 Oct 2026:** fridge remake dropped. Dumitru sent a TikTok dance (k1ng_jen, rain, 13 s) to redo "exact" with our man. Cloudflare has `pruna/p-video-replace` (0.03 USD/s 720p; accepts real people, data-URI video): `~/.claude/skills/character-swap/scripts/replace_video.py`. v1 kept the dancer's black tee for 0.5 s; v2 at 1080p had black bars; v3 at 720p with "from the very first frame" + exact jacket + face words is clean. Original audio re-muxed (model audio was 0.16 s early), upscaled to 1080x1920: `creative/persona/video/k1ng_jen/dance-final.mp4`, review pending. Spent 1.60 USD on the dance. Expression came out neutral, not the dancer's grin.

**Dance v2, 9 Oct 2026:** Dumitru wanted more realistic hands and a face that stays the same. Aleph 2 (needs Runway BYOK) and Grok edit (needs output.upload_url) are blocked on our Cloudflare. Winner: `pruna/p-video-animate` with ONE anchor frame of the scene with him in it (`anchor-0.1-swap-v2.jpg`): steady face, laughs like the dancer; `dance-final-v2.mp4` (original audio re-muxed, 1080x1920), review pending; issue: patchy pink hairline at 9-12 s. Replace with scene anchors as refs = worse face. Spent about 1.55 USD on 9 Oct (anchors 0.75, two Pruna runs 0.80).

**Genjustsu repo, 9 Oct 2026:** Dumitru shared github.com/sirioberati/Genjustsu-Open-Source-Workflow. Its core trick disguises the real person (depth silhouette, face mesh over the real face, vocals pitched +3) so Seedance via the Enhancor reseller (pass_faces) accepts the clip: a filter workaround, not adopted. Useful parts already in our flow (draft then HD, review gate, original audio restore). Proposed instead: Runway Aleph with a Runway key (best for hands), or a Seedance refinement pass on our own AI-only video.
Decision 9 Oct 2026: dance stays as `dance-final-v2.mp4` for now; Runway Aleph (needs his Runway key) is the open option if he wants more realism later.

**Redo with the merges, 11 Oct 2026:** #117 (characters, /characters) and #118 ("Put our character in", lib/character-swap.js: Nano anchor + Pruna animate by default, original sound, 1080x1920, checks) are merged on main but NOT live (server from 7 Oct, local checkout at f3083ef); Frank Mey's sheets are in #116, still open (face.jpg = v1a, full.jpg = real-front, plus new head turnaround and a fuller description: high straight hairline, mole on left cheek, never list). Redid the dance like the platform: same anchor + p-video-animate + instruction composed from Frank's sheet (describe()): `creative/persona/video/k1ng_jen/dance-final-v3.mp4`, hairline stays full pink at 9-12 s, motion sync 0.78 (v2 0.73). 0.40 USD. To use the platform itself: #116 needs his yes, then vetto-ops pulls and restarts live.

**Genjustsu retry, 11 Oct 2026:** Dumitru asked to try the Genjustsu depth-silhouette route (some moves look AI). The local install (PyTorch/Transformers for depth + SAM) was blocked by the auto-mode safety check as [Security Weaken]; nothing installed, nothing spent. Do not pursue that route again; options left: Runway Aleph with his Runway key, or keep dance-final-v3.
