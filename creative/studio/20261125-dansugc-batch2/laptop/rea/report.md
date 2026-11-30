# How this video was made: source-720-sdr.mp4

**How it was made**: Mixed production: live action 100%

- 0:05 · vertical 9:16 · 1 shots, 5.0s each on average
- Confidence 96%, based on: tool measurements
- ⚠️ **Nobody has looked at the picture yet**: live action / AI / 3D / code render come from pixel statistics only and are often wrong across the board after platform transcoding. Turn on a VLM or have an agent review the shots (`rea-video review`) before remaking from this report
- ⚠️ 1 points are uncertain, see “Open questions”

![storyboard](storyboard.jpg)

# Part one · Breakdown: how this video is built

## Production pipeline at a glance

| Stage | What this video uses | Remake approach |
|---|---|---|
| **Base picture** | live action 1 shot (100%); includes real material in 1 shot (100%) | filmed in 1 scene |
| **Packaging** | graphic | export `packaging/timeline.json` for timeline alignment |
| **Sound** | silent | — |

## Content and structure

- The whole video's content was not analysed this time (needs AI image reading); subtitle text is under “Packaging layer”

- No narrative line this time (what each shot is doing in the story needs AI image reading); the “Picture” column of the shot list is a start

## Shot list

| # | Frame | Time | Picture | Camera |
|---|---|---|---|---|
| 1 | ![#1](shots/shot_001_first.jpg) | 0:00.0 · 5.0s | — | static |

## Cast, scenes and props

- No cast extracted this time (needs AI image reading); shots where the face detector saw a face (person or character): #1

## Camera and lighting

- Framing: shot size close-up 100%; subject is a face (shot size from face height)
- Camera: fixed camera (tripod / mount / on the desk) 100%
- Lighting: three-quarter key + fill (standard set-up). Key light frame left, three-quarter front, at subject height; lighting ratio about 1.5:1 (0.6 stops); soft light (wide lit-to-shadow ramp); colour temperature warm (about 3000–4000K); background slightly soft
- Grade: natural (close to the original colours); normal saturation, normal contrast, normal blacks, overall neutral
- Format: other live footage (face as subject 100%, objects / hands as subject 0%, handheld 0%)

<details class="ref"><summary>Per-item measurements and image readings (6)</summary>

| Aspect | Item | Verdict | Sources |
|---|---|---|---|
| Framing | shot size | close-up | measured |
| Camera | camera support | fixed camera (tripod / mount / on the desk) | measured |
| Lighting | soft / hard | soft light (wide lit-to-shadow ramp) | measured |
| Lighting | colour temperature | warm (about 3000–4000K) | measured |
| Grade | colour grade | natural (close to the original colours) | measured |
| Format | video format | other live footage | measured |

- Note: lighting ratio, soft / hard, colour temperature and shot size are measured on the subject's pixels (the face when there is one, otherwise the in-focus region, which is an estimate); platform transcodes crush the shadows, so hardness and fill read conservative; camera angle, light source, catchlight and rim light follow the image readers. Where measurement and readers disagree, both are listed.

</details>

## Sound

- No audio track

## Open questions

- The VLM did not run (No VLM; live action / AI / 3D are told apart from pixel statistics only, so confidence is limited. An agent that can see images: run rea-video review, look at each shot and merge with apply-review; otherwise configure a VLM: set GEMINI_API_KEY to use Gemini directly; for another multimodal model (GPT-4o, Doubao, Qwen-VL...), set REA_VLM_BASE_URL, REA_VLM_API_KEY and REA_VLM_MODEL. Then rerun with --vlm): live action / AI / 3D is decided by signal forensics alone; configure a multimodal model and rerun with --vlm, or have an agent review the frames

# Part two · Remake plan

## Remake it yourself: do it in this order

Copy the method and the rhythm, not the pictures: keep what each part does and fill it with your own content and material.

This is a vlog. Do the steps in this order; the detail for each is in the matching subsection below.

1. **Write the content**: the original is one take, described in the shot list; write your own
2. **Shoot**: phone held vertical, mostly close-up; light: three-quarter key + fill (standard set-up) — key from the front-side of the subject, fill light or bounce board on the other side lifting the shadows, key: LED + softbox / umbrella, 45° to the front-side, a little above eye level; grade: natural (close to the original colours) (setups under “Shoot”)
3. **Edit**: follow the order and lengths in the shot list; the original is a single 5 s take
4. **Put it together and compare**: hand the shots you made to the agent; it places them on the original timeline, keeps the original where yours are missing, and renders a side-by-side comparison with the original

### Shoot

Shoot every shot of one scene before moving to the next; within a scene, shoot the wider sizes first and the close-ups last so the lighting is set only once. Leave about 1s of handle at both ends of every take.

**S1**: shots #1 (5.0s on screen)
- Lighting: three-quarter key + fill (standard set-up), key light frame left, three-quarter front, warm (about 3000–4000K)
- Setup close-up · fixed camera (tripod / mount / on the desk) · static: shots #1, 5.0s on screen, shoot about 7.0s

Gear (inferred from the measured light):
- key: LED + softbox / umbrella, 45° to the front-side, a little above eye level
- fill: bounce board or a small dim light on the other side
- optional: a rim light from behind

### Edit

- Cut in the order and lengths of the shot list
- Rhythm: 0.0 cuts per minute, 5.0s average live-action shot; 1 camera set-up(s) / location(s); 0 jump cut(s) and 0 punch-in(s) within the same set-up; inserts (screenshots / screen recordings / cards / stock) take 0%

## Appendix

### Shot by shot

Each shot has two parts: what is visible on screen, and how the tools infer it was made (with the basis); remake prompts last. Folded by default.

<details class="ref"><summary>#1 00:00.000–00:05.000 · live action + code / editor overlays (static graphics); brings in real material (live footage)</summary>

![shot_001](shots/shot_001.jpg)

**Visible on screen** (check against the frames)
- Camera / lighting: close-up; fixed camera (tripod / mount / on the desk); three-quarter key + fill (standard set-up); key light frame left, three-quarter front; lighting ratio about 1.5:1 (0.6 stops); soft light (wide lit-to-shadow ramp)
- Motion beats within the shot: 2.77s
- [AI assistant shot look] The key frames read this stretch as live action

**How it was made, as inferred by the tools** (inferred, not seen)
- Inference: live action 96%, AI-generated video 1%, AI avatar (talking head) 1% (fused_agent)
- Material: the user's real material: live footage
- Basis (tool measurements, not necessarily visible to the eye):
  - Photographic texture: noise σ=0.40, 252 colours, 8% flat blocks
  - Per-frame sharpness oscillates periodically (period 4 frames, correlation 0.47) with no duplicate frames: frame interpolation / rate conversion, or just the rhythm of a re-encode (transcodes whose platform tags were stripped show it too); not enough on its own to call AI
  - 100% of sampled frames show a frontal face on a fixed camera

- Remake: Source is live action: reshoot per the shooting plan (shot size / camera setup / lighting); run rea-video plan --mode ai to remake with AI instead; real material the user must supply: live footage (whole frame)

</details>

### Metadata clues

- Encoder: `Lavf63.1.102`

### Notes

- Deterministic forensics is reliable on motion, whole-frame pan/zoom, rendered texture and 24→30 fps conversion; telling live action from AI from 3D needs image reading (a VLM or an AI assistant's review), and a look at the frames yourself.
- Platform transcoding usually strips metadata; missing metadata proves nothing.
- The full data is in `breakdown.json`; the package for models starts at `VIDEO.md`.

---

Made with [REA-VIDEO](https://github.com/JuneYaooo/rea-video) · https://github.com/JuneYaooo/rea-video
