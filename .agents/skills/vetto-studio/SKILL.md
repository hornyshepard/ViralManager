---
name: vetto-studio
description: 'The one entry to production (step 5) in Vetto: pictures, video and landing pages, from a reference or from a brief. It asks two things (picture, video or page; a reference or only a brief), picks the route (A picture from a reference, B video from a reference video, C a piece from a brief, D a landing page), calls the specialist tools (character-swap, new-person-remake, hypit, video-study, rea-video, the video engine) and keeps the rules: one job folder, "what I understood" before money, cost and a yes before every paid call, the critic before the team sees it, every yes and no recorded. Use whenever someone sends a reference or a brief and wants something made: "fă ceva ca asta", "fă-l pe Frank așa", "remake după poza asta", "clonează video-ul", "fă unul la fel", "un UGC ca ăsta", "o animație ca asta", "storyboard", "scrie promptul", "o reclamă de 15 s", "fă un site", "landing pentru", or a TikTok/IG link with "în stilul ăsta". Not for ideas (ad-ladder) or statics in Figma (brand-design).'
---

# Vetto Studio: the entry to production

One door for everything that gets made. The person says what they want; the studio picks the route, says what it
understood and what it costs, waits for a yes, makes it, checks it and remembers the verdict. Few words, a short
plan, a cost, a yes, the result. Talk to the team in plain Romanian; prompts and files in English.

Ideas come first from `ad-ladder` (the rung, the idea and its code). When a piece arrives with a code, keep the code
on the job and on every file name.

## 1. Two questions, then the route

1. **Picture, video or page?**
2. **Is there a reference** (a photo, a clip, a link), **or only a brief / an idea?**

| Route | When | Read | Main tools |
|---|---|---|---|
| **A · Picture from a reference** | a photo or a frame to remake; a character in a new scene; a clip animated from our own picture | `references/photo.md` | `scripts/studio.py image / video`, character-swap on one frame |
| **B · Video from a reference video** | a TikTok, Reel or file and "one like it": UGC, a new person, Frank in it, an animation | `references/video-from-reference.md` | video-study, rea-video, new-person-remake, character-swap, `studio.py`, the video engine |
| **C · A piece from a brief** | no reference: a 15-30 s ad, a story, a storyboard, a prompt, a persona sheet, an adaptation plan | `references/from-brief.md` (playbooks in `method/`) | `method/` sheets and checks, hypit |
| **D · A page** | a landing page or a site for a brand or an offer | `references/page.md` | one HTML file, a private Artifact, Figma copy |

Mixed requests take one route per part (a video whose first frame is a picture: A, then B). Statics, carousels and
anything that ends in Figma go to `brand-design`. When it is unclear why the reference was chosen (its sound,
picture, trend, words), ask: "Why this one? It would help me do 1, 2, 3."

## 2. The tools the routes call (separate skills, unchanged)

| Tool | What it does |
|---|---|
| `character-swap` | Frank Mey in place of a real person, one frame or a whole video (Kling first) |
| `new-person-remake` | a short real clip with an invented new person, same moves and emotion (own repo, gates inside) |
| `hypit` | generation and edit through Cloudflare |
| `video-study`, `rea-video` | free local reading of a video: the edit in numbers, shot by shot |
| the video engine | Cartoon, Redo in a look, captions, export (`~/Projects/vetto-video-engine`, port 8771) |

## 3. Rules every route keeps

**Job folder.** One folder per job: `creative/studio/<yyyymmdd>-<slug>/` of the team's Vetto folder (`VETTO_HOME`;
on Dumitru's Mac the main checkout). `studio.py new` makes it: `job.json` (the brief in their words, the brand, the
calls, `is_ai: true`, `human_review: pending`), `ref/`, `look/`, `out/`, plus `src/ study/ rea/ NOTES.md` for video
and each tool's own files (`manifest-calls.json`). A character swap done for a job works inside the same folder.

**What I understood (gate 1, free).** Before any paid step, say in plain Romanian what the reference is (or what the
brief asks), what we keep and what changes, what comes out (length, ratio, how many), and what we reuse. Wait until
they say it is right. Read a reference in four parts: style, layout, copy, strategy. Remix, never a 1:1 copy.

**Money (gate 2).**
- No paid call without a yes in chat for that call: the estimate (what, which model, seconds or pictures, USD), the
  yes, then the call. `studio.py` refuses without `--go`.
- Name the brand (`--brand SLUG`): Vetto is asked whether the brand's cap allows it before (`vetto_spend_check`) and
  the cost is written after (`vetto_cost`), also when the call failed after the provider took it (it may be billed:
  counted at its estimate). If Vetto says no or cannot be reached, stop and tell the team. No brand, no paid call.
- Cheapest proof first: the picture before the video; 2-3 variants per round, different on purpose; with Kling, the
  riskiest 5 s first; a draft at 480p where the route allows it; at most two retries per shot.
- A standing budget ("up to 11 USD for these 10") is the yes inside that budget; stop when it would be passed. A retry
  that fixes your own prompt mistake is part of the same yes; say so. A failed call may still be billed: check before
  retrying. Quality first: a cheaper route is a choice next to the best one, never picked for them.

**Helpers (free, read-only agents).** `studio-reader` gets the job folder at every new reference, before the plan:
the parts, what to reuse, 2-3 directions, a draft prompt. `studio-critic` gets it after every generation:
PASS / FIX / NO per file. The team sees what passed (or the rest with the reason). Paid calls stay in the session the
team talks to.

**Open creative choices.** Load `antialgorithm` (and its `VETTO.md`): say the obvious version first, then move away
from it with a reason from the brand, the audience, results or the reference. Of three variants one may be "safe";
name it so. The native look, no logo or BLOB without a yes, and a past "no" always win.

**Verdicts.** Every yes or no, with their words: `studio.py pick JOB FILE yes|no --why "..."` (the taste log the
next job reads in `studio.py assets`) and `vetto_decide` for a brand in Vetto. Never leave a job without its picks:
`studio.py jobs` shows jobs that still have none.

**Limits.** Never work around a model's safety filter (no blur, mask or silhouette over a real person; decided
twice). One person per video. No real person in a video, or changed, without consent. No source song and no source
watermark in anything posted. Every output is AI and labelled so. Nothing is posted from here: finished pieces go to
the team; posting is theirs (the `social` MCP, after their own yes to the plan).

**Board (optional).** `.claude/board/vetto-studio.md` in the main checkout: queue, in progress, done.

## 4. Where the result is saved

Today: the job folder on the Mac, the cost in Vetto (`--brand`), the verdict with `vetto_decide`. Not yet: the piece
itself in Vetto (a unit in a batch on `/batches`, with its code, its state and its file or a link). That is phase 4
of the plan; until then, end every job by telling the team where the files are and which code they belong to.

## 5. The script

`scripts/studio.py` runs in the team's Vetto folder (on Dumitru's Mac the main checkout, keys in `engine/.env`;
elsewhere YOUR keys from `~/.vetto/config.env`; with the Vetto MCP, `vetto_run`). With the MCP alone, the same paid
steps are `vetto_generate` (image, video, swap, voice) with its plan, estimate and yes.
`python3 <skill dir>/scripts/studio.py --help` lists every command.
