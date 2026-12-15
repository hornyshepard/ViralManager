---
name: vetto-studio
description: 'The one entry to production (step 5) in Vetto: pictures, video and landing pages, from a reference or from a brief, on YOUR own provider key. It asks two things (picture, video or page; a reference or only a brief), picks the route (A picture from a reference, B video from a reference video, C a piece from a brief; D, a landing page, is off: no web pages yet), and keeps the rules: one job folder, "what I understood" before money, cost and a yes before every paid call, a check before anyone sees it, every yes and no recorded. Use whenever someone sends a reference or a brief and wants something made: "make one like this", "remake this photo", "clone this video", "a UGC like this", "an animation like this", "storyboard", "write the prompt", "a 15 s ad", "make a site", "a landing page for", "fă ceva ca asta", "clonează video-ul", or a TikTok/IG link with "in this style". Not for ideas (ad-ladder) or statics in Figma (brand-design).'
---

# Vetto Studio: the entry to production

One door for everything that gets made. The person says what they want; the studio picks the route, says what it
understood and what it costs, waits for a yes, makes it, checks it and remembers the verdict. Few words, a short
plan, a cost, a yes, the result. Talk to the person in their language; prompts and files in English.

Ideas come first from `ad-ladder` (the rung, the idea and its code). When a piece arrives with a code, keep the code
on the job and on every file name.

## 1. Two questions, then the route

1. **Picture, video or page?**
2. **Is there a reference** (a photo, a clip, a link), **or only a brief / an idea?**

| Route | When | Read | Main tools |
|---|---|---|---|
| **A · Picture from a reference** | a photo or a frame to remake; a character in a new scene; a clip animated from our own picture | `references/photo.md` | `scripts/studio.py image / video` |
| **B · Video from a reference video** | a TikTok, Reel or file and "one like it": UGC, a new person, an animation | `references/video-from-reference.md` | `video-study`, `studio.py` |
| **C · A piece from a brief** | no reference: a 15-30 s ad, a story, a storyboard, a prompt, a character sheet | `references/from-brief.md` | `studio.py` |
| **D · A page: off** | a landing page or a site. **Vetto makes no web pages yet** (decided 9 Dec 2026): say so plainly and offer the statics or a carousel for it (`brand-design`) | `references/page.md` (kept, not used) | none |

Mixed requests take one route per part (a video whose first frame is a picture: A, then B). Statics, carousels and
anything that ends in Figma go to `brand-design`. A static or a carousel is sent to generation only after its brief
is approved (since 9 Dec 2026): fill it with `vetto_piece_brief`, one question at a time, and wait for the person's
yes; until then Vetto refuses the move and the piece stays where it is. When it is unclear why the reference was chosen (its sound,
picture, trend, words), ask: "Why this one? It would help me do 1, 2, 3."

## 2. The tools the routes call

| Tool | What it does |
|---|---|
| `scripts/studio.py` | the job folder, free looks at a reference, and the paid calls: picture (nano-banana-pro), video (Seedance 2.0) on Cloudflare, a swap on a real clip (Kling V3 Omni) on Replicate |
| `video-study` | free local reading of a video: the edit in numbers, shot by shot |
| `antialgorithm` | the obvious version first, then away from it with a reason |
| your own editor | captions, music, the cut, export (CapCut, Premiere, DaVinci...) |

## 3. Rules every route keeps

**Job folder.** One folder per job: `studio/<yyyymmdd>-<slug>/` in your work folder (`VETTO_HOME`, default
`~/Vetto`). `studio.py new` makes it: `job.json` (the brief in their words, the brand, the calls, `is_ai: true`,
`human_review: pending`), `ref/`, `look/`, `out/`, plus `src/ study/ NOTES.md` for video.

**What I understood (gate 1, free).** Before any paid step, say in plain words what the reference is (or what the
brief asks), what we keep and what changes, what comes out (length, ratio, how many), and what we reuse. Wait until
they say it is right. Read a reference in four parts: style, layout, copy, strategy. Remix, never a 1:1 copy.

**Money (gate 2).**
- Pictures and video clips are made by Vetto with `vetto_generate`, paid with Vetto's own key: nothing to set up on
  your machine. Without `confirm` it gives the estimate and the caps; on the yes, `confirm: true` with the person's
  words; `vetto_generation` brings the files. Only a swap on a real clip (Replicate) runs on **your own key** from
  `~/.vetto/config.env`, never on anyone else's. No key, no call: say which key is missing.
- No paid call without a yes in chat for that call: the estimate (what, which model, seconds or pictures, USD), the
  yes, then the call. `studio.py` refuses without `--go`.
- With a brand in Vetto (`--brand SLUG`): Vetto is asked whether the brand's cap allows it before
  (`vetto_spend_check`) and the cost is written after (`vetto_cost`), also when the call failed after the provider
  took it (it may be billed: counted at its estimate). If Vetto says no or cannot be reached, stop and say so. Without a brand, the cost is logged in `studio/spend.jsonl`.
- Cheapest proof first: the picture before the video; 2-3 variants per round, different on purpose; with Kling, the
  riskiest 5 s first; a draft at 480p where the route allows it; at most two retries per shot.
- A standing budget ("up to 11 USD for these 10") is the yes inside that budget; stop when it would be passed. A retry
  that fixes your own prompt mistake is part of the same yes; say so. A failed call may still be billed: check before
  retrying. Quality first: a cheaper route is a choice next to the best one, never picked for them.

**Check before anyone sees it (free).** After every generation, look at every file yourself, at full size: hands,
face drift, extra objects, garbled text, the "so AI" look, the reference's watermark, one person per video. Say
PASS / FIX / NO per file; show what passed, and the rest with the reason.

**Open creative choices.** Load `antialgorithm` (and its `VETTO.md`): say the obvious version first, then move away
from it with a reason from the brand, the audience, results or the reference. Of three variants one may be "safe";
name it so. The native look, no logo or mascot without a yes, and a past "no" always win.

**Verdicts.** Every yes or no, with their words: `studio.py pick JOB FILE yes|no --why "..."` (the taste log the
next job reads in `studio.py assets`) and `vetto_decide` for a brand in Vetto. Never leave a job without its picks:
`studio.py jobs` shows jobs that still have none.

**Limits.** Never work around a model's safety filter (no blur, mask or silhouette over a real person). One person
per video. No real person in a video, or changed, without their consent; swaps only into a character the brand owns
or an invented person. No source song and no source watermark in anything posted. Every output is AI and labelled
so. Nothing is posted from here: finished pieces go to the person; posting is theirs.

## 4. Where the result is saved: the piece in Vetto

The job folder in your work folder. With a brand in Vetto (`--brand SLUG`), every job is also one **piece** in Vetto
(a unit of a batch): kind, made in Claude with `vetto-studio`, links to its files (the files stay in the job folder),
its cost and its state. `studio.py` calls Vetto itself (`scripts/vetto_piece.py`):

| Step of the job | `studio.py` | With the Vetto MCP alone |
|---|---|---|
| Job started | `new ... --brand SLUG [--kind static\|video\|page\|carousel\|story] [--batch ID\|CODE \| --subject "..."] [--code "..."]`: *reference found* (*script written* with no reference); `--piece pc_...` works on a piece that exists | `vetto_new_piece` |
| A paid call Vetto allowed | *sent to generation* | `vetto_piece_state` |
| A result | its file linked, *generated*; a later round only adds its files | `vetto_piece_files`, `vetto_piece_state` |
| Its cost | written on the piece (counted under the brand's cap, once) | `vetto_piece_cost` |
| The person's yes | `pick JOB FILE yes --why "..." --words "their exact words"`: *approved* | `vetto_piece_state` `approved` with `words` and `said_by: "person"` (only a person approves; without it Vetto keeps a proposal) |

No brand, or no Vetto: every step prints `NOT SAVED IN VETTO: <why>. To save it: <command>`; say it, never skip it.
`studio.py piece JOB --brand SLUG` saves a job later and replays where it got to. After the person's yes, upload the pictures they kept (the "yes" picks only, never every attempt) with `vetto_piece_pictures` (the piece, the paths of those files in `out/`): Vetto keeps them with the brand and the card shows the picture. Give the Batches link (the `app_url` the answer returned; with none, name no link), the piece's code, state and cost, and that every attempt stays on the person's computer at `<path>`: only the kept pictures are in Vetto.
If the upload fails, say so with its words and give the path. Not saved: say the NOT SAVED IN VETTO line and why.

## 5. The script

`python3 <skill dir>/scripts/studio.py --help` lists every command. It needs Python 3, ffmpeg, Pillow, and yt-dlp for
links. Pictures and video: `vetto_generate`, no key needed. The script's own `image` and `video` commands are for working
without Vetto and need `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN`; a swap needs `REPLICATE_API_TOKEN`; both in
`~/.vetto/config.env`.
