---
name: vetto-studio
description: Turn a photo or video reference the team sends into new pictures and video for Vetto and FeedMe, built on what already exists (Fred May, Frank Mey, props, approved refs, past picks) plus what is new. Use whenever Dumitru or Alina send a reference and want something made from it, e.g. "fă ceva ca asta", "fă-l pe Frank așa", "același cadru cu personajul nostru", "gen pe referința asta", "remake după poza asta", "vreau 3 variante după video-ul ăsta", a TikTok/IG link with "în stilul ăsta", or any "generate from this reference". One folder per job, a cost estimate before every paid call, every yes/no recorded so the next job starts from the team's taste.
---

# Vetto Studio

The team sends a reference; the studio sends back pictures or video. It is operative: few words, a short plan, a
cost, a yes, the result. Talk to the team in plain Romanian; prompts and files in English.

The script is `scripts/studio.py` next to this file. It runs in the team's Vetto folder (`VETTO_HOME`; on Dumitru's
Mac the main checkout `/Users/dumitrubabara/Downloads/ViralManager`, whose `engine/.env` holds the keys; with the
Vetto MCP, `vetto_run` runs it there). Without that checkout it uses YOUR provider keys from `~/.vetto/config.env`.
Jobs live in `creative/studio/<date>-<slug>/` of that folder (not in git). With the MCP alone (no Python), the same
paid steps are `vetto_generate` (image, video, swap, voice) with its plan, estimate and yes. `python3 <skill dir>/scripts/studio.py --help` lists every command.

## The Studio environment

The Studio is its own group in the Code-tab sidebar, with a desk session ("Studio · birou"), a board with the
objective, workflow and task queue (`.claude/board/vetto-studio.md` in the main checkout), and two read-only
sub-agents: **studio-reader** (step 2-3 below) and **studio-critic** (step 6). When those agents exist, hand them
the job folder instead of doing those steps yourself; paid calls always stay in the session the team talks to.

## The loop (every job)

1. **Intake (free).** `studio.py new REF... --brief "<what they asked, their words>"`. A TikTok/IG link is
   downloaded. Videos get info, a contact sheet and key frames in `look/`. Look at them (Read the jpgs).
2. **Read the reference by parts (free).** Write `parts` into the plan you show: style (look, grade, medium),
   layout (framing, camera, distance, ratio), copy (any text), strategy (why it works: hook, joke, format).
   Say which parts you KEEP from the reference and which you CHANGE. Default: keep the structure, change the subject
   to ours; never a 1:1 copy of someone else's piece (remix, not copy).
3. **Pull what is already built (free).** `studio.py assets` (add `--all` for each character's must_keep/never).
   - A character in the picture: Frank Mey (realistic) or Fred May (PS2 style), refs from
     `system/characters/<id>/` (face.jpg first, then waist/full). Only Figma-approved refs
     (`creative/persona/approved-refs.json`). Copy their `must_keep` and `never` into the prompt.
   - Props: `creative/props/` (pink jacket, yellow helmet, sunglasses, plaid bag).
   - Past YES picks: reuse their prompt and refs as the starting point. Past NO's: say how you avoid them.
   - Brand book is knowledge, not a rule. No BLOB and no logo unless they ask for it.
4. **Plan + cost, then wait.** Show in a few lines: the parts (keep/change), which assets go in, the route, how many
   variants, and the estimate the script prints (run the paid command WITHOUT `--go`). Then stop and wait for a yes.
5. **Generate (paid, after the yes).** The same command with `--go`. Cheapest proof first:
   - picture first, video after: get a key frame right with `image` (about 0.15 USD), then animate it with
     `video --first <that frame>`; a wrong picture never becomes a paid video;
   - 2-3 variants at most per round, different on purpose (say what differs);
   - for a real person swapped out of a video: `swap` on the riskiest 5 s first, the rest only after that is right.
6. **Show and check.** `studio.py sheet JOB` for a side-by-side; look at it yourself first (hands, face drift,
   extra objects, garbled text, the "so AI" look). Send the files to the team with one line each.
7. **Record the verdict.** Every yes or no from the team: `studio.py pick JOB FILE yes|no --why "<their words>"`.
   This feeds the taste log the next job reads in step 3.

## Routes

| Want | Command | Cost |
|---|---|---|
| A picture from refs (a character in a new scene, a prop, a remake of a photo's framing) | `image --ref ... --prompt` | ~0.15 USD each |
| A clip from our own picture (first frame, or first+last) | `video --first IMG [--last IMG] --person` | mini 0.09 USD/s, fast 0.12, full ~0.15 (720p, 4-12 s) |
| A clip from refs only, no first frame | `video --ref IMG --ref IMG --person` | same |
| A real person in a video -> our character, same moves/camera | `swap --video CLIP --ref face --ref waist` | ~0.17 USD/s (pro), 3 s min, parts of 3-10 s |
| Our app on a phone in a scene | the phone-screen-swap skill | see it |
| A full edit (several clips, captions, sound) | the video-clone skill, or the hypit skill | see it |

## Prompting (what has worked)

- Name the refs by order: "Image 1 is Frank: face, pink buzzcut and clothes exactly from it. Image 2 is the place:
  geometry only." Kling: `<<<video_1>>>`, `<<<image_1>>>`.
- Describe the face (narrow face, long prominent nose) and the exact outfit, "from the very first frame", or it
  drifts to a generic face and the source's clothes.
- Native look by default: "phone photo/phone camera, natural hand sway, soft real light, slightly imperfect,
  lived-in", "no captions, no text on screen, no watermark". Text goes on later, by hand or in the edit.
- Say the camera distance and what must be visible ("whole body down to the sneakers") or the person comes out too
  big. Describe the place, never the camera position as an object ("from inside the fridge" drew a fridge door).
- Small text on clothes = a print: make it exact locally, show it LARGE in a ref.

## Hard limits

- **No paid call without a yes in chat for that call.** The script refuses to call without `--go`. Report the real
  total after (`studio.py spend`). Name the brand (`--brand SLUG`, once per job): with `--go` the script asks Vetto
  whether the brand's cap allows the call and writes the cost into Vetto after it (`system/COST-RECORD.md`). If Vetto
  says no, or cannot be reached, stop and tell the team; `VETTO_COST=off` only after their yes for that. A retry that fixes your own prompt mistake is part of the same yes; say so.
- **Real people:** Seedance refuses inputs that show a real person. Do not blur, mask or disguise a person to get
  past a filter (decided twice, 11 and 15 Oct 2026). Use `swap` (Kling) or a still frame instead.
- Someone else's video as a source: say in one line if it is not clear we may use it; suggest the TikTok library
  sound and a credit when posting.
- Every output is AI: the job keeps `is_ai: true` and `human_review: pending` until a pick.
- Nothing is posted or published from here. Finished pieces go to the team; posting is the team's (the `social` MCP, only after their own yes to the plan).
