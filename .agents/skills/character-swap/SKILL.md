---
name: character-swap
description: Put one of our AI personas (today the realistic pink-buzzcut man, Frank Mey, from system/characters/frank-mey) in place of a real person in a photo or a frame of a real video, keeping everything else exactly as it was. Use this whenever Dumitru or Alina send a video or photo with a person and want "our character" instead, e.g. "character swap", "pune-l pe el în locul ei", "schimbă persoana din video", "fă-l pe el în video", "înlocuiește fata cu personajul nostru", "fă un ss și schimbă-l cu personajul", or any face/person/body swap with a persona, even when they do not say "swap". Covers whole videos too ("fă același dans cu personajul nostru", trend remakes with the same moves, place and sound): for a video with a real person the first choice is Kling V3 Omni on Replicate (since 15 Oct 2026), with Pruna on Cloudflare as the second choice, plus what each route costs.
---

# Character swap

Puts a persona into real footage. The promise to the team is "only the person changes": same room, same objects,
same light, same framing. Everything below exists to keep that promise, because the image model changes far more
than it is asked to, and the fixes are cheap and local once you know where to look.

Talk to the team in plain Romanian, say what happened and what it cost. The team decides; propose, never impose.

## Before anything

- **Paid calls need a yes.** Each nano-banana call is about 0.15 USD, Kling about 0.17 USD per second of video.
  Show the estimate and ask before the first call; a retry that fixes your own prompt mistake is part of the same
  request, but report the total.
- **Every paid call goes through Vetto's money gate.** The scripts (`swap_frame.py`, `replace_video.py`,
  `grok_edit.py`, `aleph_edit.py`) take `--brand SLUG` (or `VETTO_BRAND`): before the call they ask Vetto whether the
  brand's cap allows the estimate and stop if not; after it they write the cost into Vetto, a failed call that
  Cloudflare took at its estimate too (`scripts/_gate.py`, `tools/vetto-cost/vetto_cost.py`). No brand, no paid call.
  A Kling swap goes through `vetto-studio` (`studio.py swap --brand`), which does the same.
- **Every output is saved into Vetto as part of a piece.** A swap belongs to a piece: usually the `vetto-studio`
  job's (`studio.py new ... --brand`, its id is `piece` in the job's `job.json`), else one made with
  `python3 tools/vetto-cost/vetto_piece.py new --brand SLUG --kind video|static --made-with character-swap --subject "..."`
  (MCP: `vetto_new_piece`). Pass it to the scripts as `--piece pc_...` (or `VETTO_PIECE`): the call moves the piece to
  *sent to generation*, the cost is written on the piece, and the output file is linked and the piece moves to
  *generated* (`_gate.made`). The team's yes on the result: `vetto_piece_state` `approved` with their own words and `said_by: "person"` (only a person approves).
  Without `--piece` the script prints `NOT SAVED IN VETTO` with the command that saves it: say it to the team.
- **A real person is in the source.** The swap removes them, but it uses their performance. If it is not clear
  that the team may use the footage, say so in one line.
- **Never work around a provider's safety filter** (blurring or masking the person so a model accepts the video).
  If a provider refuses real people, use another route or a still frame.
  Example of what not to copy: the open-source "Genjustsu" workflow (sirioberati, Oct 2026) turns the real person
  into a depth silhouette or draws a face mesh over them and pitch-shifts their voice so Seedance (through a reseller
  with `pass_faces`) accepts the clip. Its draft-then-HD step, mask review and original-audio restore are fine ideas.
  Its depth-silhouette route was tried on 11 Oct 2026 at Dumitru's request: the environment's safety check blocked the
  setup as weakening a security control. Do not pursue that route; offer the routes in the table instead.
- Every output is AI: write it to a manifest with `is_ai: true` and `human_review: pending`.

## Whole video or one frame?

| Route | Status (15 Oct 2026) |
|---|---|
| **One frame / photo** (this skill's main flow) | Works. About 0.15 USD per try, the rest is free and local. |
| Whole video, Seedance 2.0 on Cloudflare | Refused: ByteDance blocks any input video with a real person (`InputVideoSensitiveContentDetected.PrivacyInformation`). Also `reference_video` must be a web URL. Do not retry. |
| **Whole video with a real person, Kling V3 Omni on Replicate** (our key) | **First choice since 15 Oct 2026.** Edits the source video itself, so camera, moves and place stay; no anchor picture. About 0.17 USD/s at 1080p. Kept the back text readable on the House of Errors reel (14 Oct) and beat Pruna on Radar #78 (15 Oct). See "A real person in a video: Kling first" below. |
| Whole video with a real person, Pruna `p-video-animate` / `p-video-replace` on Cloudflare | **Second choice.** Worked on dances shot in one take (8 to 11 Oct: 13 s rain dance, night street), but the moves followed only loosely (motion correlation 0.3 to 0.8 on most clips, 0.01 on the hen) and the anchor wins over the source: swap 2 (Radar #78, 15 Oct, 0.78 USD) came out wrong, Dumitru rejected it. 0.03 USD/s at 720p. Use `scripts/replace_video.py`, see "The Pruna flow" below. |
| Whole video, Wan 2.2 Animate "replace" (fal.ai) | Not needed any more; would need `FAL_KEY`. |
| Whole video, Runway Aleph 2 on Replicate (`runwayml/aleph-2`) | Reachable since 14 Oct 2026 (about 0.28 USD/s, 2 to 30 s). Keeps motion and camera exactly, but garbled small print on the jacket back: Kling won that bake-off. Use only if Kling fails on a clip. |
| Whole video, xAI Grok edit on Cloudflare | Blocked (9 Oct 2026): needs `output.upload_url` (somewhere it can upload the result). Revisit if the team adds R2 storage. |
| Generated remake (same story, the persona acts it) | Works (4 s test, `remake_clip.py`, tag `feedme-legacy-2026-11`): key frames from the frame flow, then Seedance 2.0 first/last-frame clips (`use_virtual_avatar: true`, about 0.15 USD/s at 720p). The motion is the model's, not 1:1; use it only when the source cannot be used. |

For a whole video with a real person, use the Kling route; for a still, the frame flow.

## A real person in a video: Kling first

Decided on 15 Oct 2026 (Dumitru): Pruna is no longer the first choice. Swap 2 (Radar #78, a mirror selfie) came out
wrong because the anchor picture put Frank far from the mirror, full body, in another room, and Pruna `animate`
then followed the anchor, not the phone, the moves or the camera. Kling edits the source video itself: there is no
anchor to get wrong and nothing to pay before the video.

- **Model:** `kwaivgi/kling-v3-omni-video` on Replicate (`REPLICATE_API_KEY` in `engine/.env` of the main checkout, or your
  `REPLICATE_API_TOKEN` in `~/.vetto/config.env`), mode `pro` (1080p),
  the source video as the base (`video_reference_type: base`), up to 4 approved pictures of the persona as
  `reference_images`. Tag them in the prompt as `<<<video_1>>>` and `<<<image_1>>>`, `<<<image_2>>>`. The prompt
  carries the same lessons as for Pruna: "from the very first frame", the exact outfit, the face, "only the person
  changes". Replicate answers 403 to a request without a User-Agent header.
- **Cost:** about 0.168 USD per billed second, a part is billed at 3 s at least: 5 s is about 0.84 USD, 10.6 s about
  2.0 USD. Say the number and wait for the yes before the first call.
- **Limits, check them before paying:** a part of 3 to 10 s (a longer shot is split, a shorter one is held on its
  last frame and cut off again), at least 24 fps (a 23 fps source needs `-vf fps=30` first), at least 720 px on each
  side. The output is 1080 px. On the House of Errors reel the parts overlapped by 0.4 s and were crossfaded.
- **Test 5 seconds first.** Before the whole clip, cut the 5 s that hold the riskiest things (the fastest move, a
  hand in front of the face, a phone or another object, small text on clothes) and run Kling once on that
  (about 0.84 USD). Put it next to the source at full size: face, outfit, hands, the object, the text, the camera.
  Pay for the rest only after that. If the probe is wrong, change the prompt or the route; do not run the whole clip
  to find out.
- **Small text on clothes is a print, not text.** Models garble small letters: on the House of Errors jacket Aleph 2
  and Pruna `p-video-edit` garbled the back text, and Kling kept it readable only when the reference showed the print
  LARGE (`jacket-back-a-big`). So: make the print exact on a clean picture, locally, show it large in a reference,
  save it as PNG (JPEG 4:2:0 turns thin yellow strokes orange), and check the text in the 5 s probe. A separate text
  insert at the end is not what the team wants: the words must be ON the jacket (Dumitru, 14 Oct).
- **Not solved yet (Radar #78, 15 Oct):** the original man's tanned, orange hands stayed next to Frank's pale face;
  Frank was dressed in his sheet outfit (pale-blue zip-up), not the yellow polo of the source, so say the outfit if
  the source's one matters; accessories of the original (watch, ring) may or may not stay. It kept the moves, the
  phone, the framing and the smile. This is two clips (Radar #78 and House of Errors): treat it as a precedent, not
  a rule.
- **Time and retries:** a part took 4 to 7 minutes; one timed out at Replicate once and a retry worked. A failed
  call may still have been billed: check the Replicate bill before retrying.
- **After:** the original sound goes back from t=0 (same command as in the Pruna flow), then the checks and the
  manifest as on every route.
- **In the engine:** PR 132 makes `kling` the default route for a real person (`engine/lib/character-swap.js`; it
  brings each part to 30 fps and 720 px by itself). It was open on 15 Oct 2026 and waits for Dumitru's yes to merge
  and restart, so until it is live the app still offers Pruna first: do not take that default for a real person.
  By hand: `replicate_edit.py kling --video IN.mp4 --ref a.jpg --prompt-file p.txt --out OUT.mp4 --dry`
  (that script was never in git).
- **Genjustsu again?** It hides the real person from Seedance's filter, so no (second time on 15 Oct). Plain Kling
  against Genjustsu-style preparation plus Kling on Radar #78: both about 2.0 USD, the preparation lost the smile and
  kept the watch and ring (one clip). Files: `kling-vs-genjustsu-radar78/` in the main checkout's old persona folder (not in git).

## The Pruna flow (second choice)

Use it when the team asks for Pruna, or for a dance with a still camera where it already worked. Its trap: the anchor
wins over the source. An anchor with another framing or another action than the source frame is followed (swap 2:
wider shot; CRAFT reel: eating anchor, so no curtain pull). Take the anchor from the segment's own first frame.

```
frames.py info SOURCE.mp4 ; frames.py sheet SOURCE.mp4 sheet.jpg --fps 2      # what happens, sound or not
# best Pruna mode so far: one anchor frame of THIS scene with him in it (frame flow, step 2), then animate it with the source
swap_frame.py first-frame.jpg --tag v1 ... --pose "The camera is as far away as in the original: ... whole body ..."
replace_video.py SOURCE.mp4 out-v1.mp4 --mode animate --refs first-frame-swap-v1.jpg --instruction "..." --dry
```

Two modes, same price (0.03 USD/s at 720p):
- `--mode animate` + ONE anchor frame of this scene with him in it: **the steadiest face**, and he takes the
  source's expressions (he laughed like the dancer). Motion follows the source a little less tightly. Chosen on
  9 Oct 2026 (`dance-final-v2.mp4`).
- `--mode replace` + the persona's photos (face close-up, full-body front, waist-up): the tightest motion, but the
  face drifts and comes out serious. Do NOT give it frames of the scene as references: the face got older and
  grimacing.
- For the anchor, say the camera distance and "whole body visible down to the sneakers", or he comes out too big.
  In rain or snow skip `composite_frame.py`: the drops differ in every frame and the mask covers everything.

Learned on the window reel (14 Oct 2026, `creative/persona/video/ig-DeRetcutC5s/`, 0.90 USD):
- **A camera move (zoom, drift) or a prop change: stabilise, animate, put back.** `p-video-animate` starts from the
  anchor's framing and adds its own slow push-in, so the source's zoom from the building was lost. Stabilise the shot to
  the anchor's framing (`track.py`), animate that, register each model frame back (ECC on the wall and frame, 0.92-0.99),
  and paste it only inside the area that changes (the window glass) of each original frame (`composite.py`). The building,
  the zoom and the drift stay the source's pixels; the anchor can change props (shawarma instead of a salad).
- **`p-video-replace` with a prop change in the instruction invented a new close-up room**, no zoom, no window. Use
  animate with an anchor that already shows the props.
- **Logos and end cards are local**, never generated: the brand face from `engine/public/feedme/face.svg`, printed into
  the bag (multiply) and hidden where the curtain or an arm passes; a flat overlay end card is painted out (inpaint) and
  redrawn with the same timing (`bag.py`, `card.py`).
- A colour fit with gain and offset, read on a dim wall, turned a white curtain cyan; a per-channel multiplier did not.
- **A room grade read on the wall still turns a white prop blue** once it fills the frame (the curtain closing at 8 s,
  flagged in review: "the curtain changes colour fast"). Recolour that prop to the source's own tint and brightness,
  matched to the frame after the cut, and pick it out on the graded frame, where it is clearly cooler than wall, skin
  and clothes.
- **Look for extra body parts in every fast-motion frame.** The model added a second, armless hand gripping the
  curtain in the upper pane for 14 frames. Track it and rebuild the background through it; an inpaint smears.

Learned on the dance (8 Oct 2026), each one cost a retry:
- **Say "from the very first frame"** and describe the outfit exactly (for the pink-buzzcut man: short pale-blue
  zip-up jacket with a small stand-up collar and no lapels, open over a white crew-neck tee). Otherwise the first
  half second keeps the original person's clothes and the jacket turns into a lapel overshirt.
- **Describe his face** (narrow face, long prominent nose), or it drifts to a generic face with pink hair.
- **Stay at 720p.** 1080p returned two black vertical bars across the whole video. Upscale locally instead.
- Requests above about 6.5 MB failed with "property input is required"; `replace_video.py` therefore sends the
  video as a temporary URL from the engine's public folder (deleted after the call).
- **Put the original sound back.** The model's audio started 0.16 s early (off the beat). Check that the video is
  frame-aligned with the source (motion energy, lag 0), then mux the source audio from t=0:
  `ffmpeg -i out.mp4 -i SOURCE.mp4 -map 0:v -map 1:a -vf scale=1080:1920:flags=lanczos -c:v libx264 -crf 17 -c:a copy -shortest final.mp4`
- Check the contact sheet for black bars, outfit flips, a different face, and compare side by side with the source.
- Expressions follow the source only loosely (the dancer's big grin came out neutral); say so when reporting.
- The source is someone else's video: when posting, use the sound from TikTok's library and consider crediting the creator.

## The frame flow

Scripts are in `scripts/` next to this file (call them with `python3 <skill dir>/scripts/...`). Work in a folder
per source: `creative/swaps/<source-stem>/` in the main checkout (not in git). A worked example with every command is
in `references/example-2026-10-08.md`; read it when a step is unclear.

### 1. Look at the video and pick the moment

```
frames.py info VIDEO                       # size, rotation, audio, brightness over time (dark start/end)
frames.py sheet VIDEO sheet.jpg --start 1 --end 19 --fps 2
frames.py sharp VIDEO --around 5.5         # sharpest frames near the moment
frames.py frame VIDEO 5.7 frame-5.7s.jpg   # full size, upright
```

Pick a moment that reads at once: one clear gesture, face visible, little motion blur. Propose it with one line
on why (for example "brațele încrucișate, se uită în frigider, neimpresionată"); if two moments are equally good,
show both and let the team pick.

### 2. The paid swap

```
swap_frame.py frame-5.7s.jpg --tag v1 --who "young woman" \
  --scene "a young woman stands in a dark kitchen at night, arms crossed, looking straight at the camera with an unimpressed face." \
  --pose "His arms are crossed across his chest the same way, cropped by the bottom edge at the same height; ..." \
  --light "soft, weak, cool light on the face from the front, deep shadows, the picture dark and underexposed" --dry
```

Run with `--dry` first to read the prompt, then without it (and with `--brand SLUG`) after the yes. For a second key frame of the same
video, pass `--scene-ref` with the first finished frame: it replaces the studio photo as the second reference, so
his light and size match (without it the second frame came out lit like a studio portrait). The persona (refs, look, default
outfit) comes from `PERSONAS` in `swap_frame.py`; the default outfit is the persona's own (for the pink-buzzcut
man: pale-blue jacket, white tee), because the persona is recognised by it. Use `--outfit` only if asked.

What to write, and why:
- `--scene`: the place and what the person does. **Never the camera position**: "seen from inside the fridge"
  made the model draw a fridge door and pull the camera back.
- `--pose`: place and size in the frame, where the frame cuts the body, arms, head, gaze, expression. Without it
  the model makes him smaller and shows more of the body.
- `--light`: how dim and from where. The model lights the persona like a studio portrait unless told the picture
  is dark; in a dark room say "dark and underexposed".

### 3. Look at the result before showing it

Compare with `frames.py compare cmp.jpg frame.jpg frame-swap-v1.jpg`. Reject and fix the prompt (one more paid
try) if the camera moved or zoomed, the person is a different size, objects were added at the edges, or he is
much brighter than the room. Small things are fixed for free in the next steps.

### 4. Keep the original frame around him (free)

```
composite_frame.py frame-5.7s.jpg frame-5.7s-swap-v2.jpg final.jpg --band 0,0.36
```

`--band` is a horizontal strip with no person in either image (ceiling, top cabinets); the registration
correlation should be above 0.95, otherwise pick another band. Check the edges at full size, brightened:
`frames.py compare edges.jpg frame.jpg final.jpg --box x0,y0,x1,y1 --brighten 2`. A faint ghost of the old
person (often the shadow side of an arm) means the mask is too tight: raise `--dilate` or lower `--thresh`.

### 5. Remove what the model invented where the old person hid the background (free)

The model fills the hidden area with plausible objects (bottles on a counter). The truth is often visible in
another moment of the same video, when the person stands elsewhere:

```
frames.py sheet VIDEO region.jpg --crop x,y,w,h --brighten 1.8   # where is that area visible?
frames.py frame VIDEO 11.0 plate.jpg
frames.py grid final.jpg g1.jpg --box ...  ;  frames.py grid plate.jpg g2.jpg --box ...   # trace outlines
patch_zone.py final.jpg --orig frame.jpg --plate plate.jpg --zone x0,y0,x1,y1 --side left \
  --new-edge "y:x,..." --old-edge "y:x,..." --ref-box x0,y0,x1,y1
```

Trace edges carefully: on a grid image the labels are full-size pixels, so read them off the labels, not the
screen position. Re-check brightened: no slice of the old person's clothes, no smeared or doubled objects.

### 6. Hands (free)

The model copies the old person's hands: manicure, rings, bracelets. Pale or glossy nails on a man read as
painted. Fix with `fix_nails.py final.jpg --boxes "x0,y0,x1,y1;..."` (one box per nail, from a grid image).
Rings or bracelets: do not erase them locally; name them and offer one more paid try with the hands described.

### 7. Final check and hand-over

Full frame side by side with the original, then these at full size: face and hairline, the outline against the
background, hands and nails, the area the old person hid, the frame edges. Write the manifest entry (the paid
script does it; add the local steps you ran), send the file with `SendUserFile`, and report in Romanian:
which moment and why, what is identical, what changed, what went wrong on the way, the cost.

## Adding a persona

Add an entry to `PERSONAS` in `scripts/swap_frame.py`: two approved photos (face first, then full outfit), a
one-line look and the default outfit. Take them from the persona's `character.json`; use only approved images.
