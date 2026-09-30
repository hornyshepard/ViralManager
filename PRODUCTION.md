# Feed Me TikTok production

Five original videos based on the five edit ideas in `IDEAS.md`. English-language humor, vertical smartphone footage, short off-camera voice lines, locally rendered meme text, original synthesized sound, and a short Feed Me end card.

Open [the video gallery](production/exports/index.html). The exports folder contains each MP4, JPEG cover, spoken-dialogue SRT, and posting caption. These are produced files, not generation prompts awaiting execution.

## Creative decisions

| Idea | Original version | Export |
| --- | --- | --- |
| Feed Me suggests dessert | A full diner discovers her separate dessert stomach | `01-dessert.mp4` · 9.8s |
| Surprise me gets it right | A skeptical amateur critic owes the app an apology | `02-perfect-pick.mp4` · 9.8s |
| App picks your obsession | A sophisticated palate turns out to be a giant bowl of fries | `03-potato-obsession.mp4` · 9.8s |
| Friend vetoes dinner | Pizza and sushi fail; plain bread is finally cuisine | `04-picky-friend.mp4` · 11.8s |
| Indecisive group chat | Everyone has notes as soon as someone picks pizza | `05-group-chat.mp4` · 11.8s |

The exact IDEAS.md concepts are retained in `campaign.json`; the scripts are original adaptations. Source clips were downloaded for analysis and are never included in the final edits. Film characters, source music, creator voices, and source dialogue were not used. The fifth source itself is an indifference montage; the group-chat interpretation comes from the proposed edit in IDEAS.md.

The website's metadata describes nearby dish discovery, learning taste, swiping, and ordering. Its shipped interface includes **Surprise me** and **Desserts**. Cream `#fcf1d4`, ink `#16100c`, coral `#ff5c5c`, the mascot, and the slogan come from the [brand site](https://feedmeplzthanks.com/). Food in these videos is illustrative; it is not presented as an actual restaurant listing. Barlow Condensed is bundled with its SIL Open Font License in `production/brand/fonts`.

## Reproduce or edit

Requirements: Python 3.10+ with the packages in `requirements.txt`, FFmpeg, and FFprobe. This run used Python 3.14. The local text compositor avoids reliance on FFmpeg's optional `drawtext` and `subtitles` filters.

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python make_videos.py status

# Cached assets are reused; pending Runway task IDs are resumed.
.venv/bin/python make_videos.py all --workers 2

# Re-edit captions/timing locally without generating footage again.
.venv/bin/python make_videos.py render --only 04-picky-friend

# Fetch and analyze reference clips. This is a separate paid research step.
.venv/bin/python make_videos.py references --analyze-references

# A new batch can use a different campaign and asset/output directory.
.venv/bin/python make_videos.py all --campaign next-campaign.json --output production-next
```

Keys are loaded from the environment or `.env`. Supported names: `APIFY_API_KEY`, `GEMINI_API_KEY`, `RUNWAY_API_KEY`, and `ELEVENLABS_API_KEY`. The supplied spelling `EVELEN_LABS_API_KEY` and `ELEVEN_LABS_API_KEY` are accepted aliases. API credentials are never written into reports.

Change `campaign.json` to alter hooks, timed beats, voice lines, CTA, or posting text. Re-running `voice` reuses unchanged lines; re-running `render` applies text and timing changes without another video generation. `start_hold` can add a freeze-frame setup before the footage starts; it is used in the group-chat edit to align the pizza reveal with the narration.

Changing a footage prompt/seed/duration requires a new asset directory or a new video ID. The saved request fingerprint intentionally prevents silently presenting an old take as a new generation. A receipt marked `SUBMITTING` without an ID must be reconciled in provider history before any repeat paid request.

## Files and responsibilities

- `make_videos.py`: CLI orchestration, credit cap, and independent stage commands.
- `campaign.json`: five scripts, provenance, exact prompts, seeds, timing, and brand settings.
- `video_pipeline/providers.py`: credentials, cached ElevenLabs voice, resumable Runway jobs, Apify references, and downloads.
- `video_pipeline/edit.py`: text layout, safe-zone checks, original sound synthesis, voice fitting, FFmpeg assembly, SRT, covers, contact sheets, and gallery.
- `video_pipeline/review.py`: Gemini upload, agentic review, explicit standard-video fallback, cached reports, and uploaded-file cleanup.
- `.agents/skills/feedme-video-production/SKILL.md`: reusable production and review procedure for future agents.
- `production/assets/`: generated footage, voice lines, and provider receipts.
- `production/references/`: downloaded source clips, metadata, and reference analysis; research only.
- `production/edits/`: editable overlay layers, mixed audio, contact sheets, and per-file validation evidence.
- `production/reviews/`: actual model review reports and any continuity follow-up.
- `production/exports/`: delivery gallery, MP4s, covers, subtitles, and posting captions.

## Quality and cost

Footage was generated by Runway Gen-4.5 at **720×1280**, then upscaled to **1080×1920, 30 fps** for delivery. The final container is MP4 with H.264 video, AAC audio, and fast-start metadata. Do not describe the footage as native 1080p.

Each render verifies video/audio streams, dimensions, duration, readable text bounds, voice timing, and a complete FFmpeg decode. Voice lines are trimmed for silence and placed into explicit slots; the renderer refuses any line that would require more than 1.35× time compression. The separate SRT transcribes spoken lines; the burned-in captions are the meme edit and may abbreviate narration.

Gemini 3.7 Flash returned a quota error on this account. Reviews use the available Gemini 3.6 Flash agentic video feature, with independent 3.8 Flash follow-up for disputed continuity findings. Reports retain the method actually used. Direct frame review is also performed. Automated reviews are fallible; retain both the first report and any follow-up instead of erasing conflicting evidence.

Initial Runway generation: **44 seconds × 12 credits = 528 credits**, estimated **$5.28** at the [documented credit rate](https://docs.dev.runwayml.com/guides/pricing/). The campaign cap is 600 video-generation credits. Apify reference downloads, ElevenLabs speech, and Gemini analysis are separate charges/quotas and are not included in that number. No new credits were purchased.

These exports use synthetic actors and a stock synthetic voice. When publishing realistic generated footage, use the destination platform's AI-content disclosure. Nothing was posted to a brand account.

## Provider documentation used

- [Runway API reference](https://docs.dev.runwayml.com/api/) and its machine-readable `/openapi.json`.
- [ElevenLabs speech API](https://elevenlabs.io/docs/api-reference/text-to-speech/convert).
- [Gemini video understanding](https://ai.google.dev/gemini-api/docs/video-understanding) and [agentic video announcement](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-agentic-video-in-gemini/).
- [Apify TikTok video scraper inputs](https://apify.com/clockworks/tiktok-video-scraper/input-schema).
