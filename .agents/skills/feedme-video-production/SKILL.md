---
name: feedme-video-production
description: Turn a researched food meme idea list into original Feed Me TikTok videos with Runway footage, ElevenLabs voice, local captions and sound, and Gemini video review. Use for new batches, alternate hooks, and re-edits.
---

# Feed Me video production

Work from the repository root. Read `IDEAS.md`, `campaign.json`, and `PRODUCTION.md` before starting.

## Creative workflow

1. Check the current brand site, product wording, and visual assets. Do not invent product capabilities or claim example food is sold nearby. Keep an account of what was verified.
2. Obtain the selected source clips with `make_videos.py references --analyze-references`. Read the analysis. Preserve the comic mechanism, not copyrighted footage, dialogue, music, or recognizable movie characters. Record unavailable references explicitly.
3. Write one original setup and one visual payoff per video. Put the premise on screen immediately. Ask the generation model for silent, clearly staged action, natural anatomy, and room for captions. Add exact wording locally, never inside a video generation prompt.
4. Create a campaign JSON using the current schema. Each item needs a stable ID, source URL, title, idea, prompt, seed, duration (2–10 seconds for Gen-4.5), timed beat captions, timed voice lines, CTA, and post caption. Prefer short voice lines that finish well inside their slots.
5. Use a new output directory for a new batch. Do not overwrite a previous paid take. The request fingerprint prevents accidental reuse after a prompt change. Failed or uncertain submissions must be reconciled with the saved task ID before submitting again.

## Run the pipeline

```sh
.venv/bin/pip install -r requirements.txt
.venv/bin/python make_videos.py status
.venv/bin/python make_videos.py all --workers 2
```

Requires FFmpeg and FFprobe on PATH. Keys are read from environment or `.env`: `APIFY_API_KEY`, `RUNWAY_API_KEY`, `GEMINI_API_KEY`, and `ELEVENLABS_API_KEY`. The existing spelling `EVELEN_LABS_API_KEY` is also accepted. Never print keys.

Use `generate`, `voice`, `render`, or `review` to run a single stage, and `--only VIDEO_ID` to target one edit. Rendering has no paid API calls when the brand assets are already cached. Generation resumes saved tasks and reuses completed files. The campaign credit cap applies to Runway video generation; voice, analysis, and reference scraping have separate small costs.

## Review the result

- Inspect `production/edits/VIDEO_ID/contact-sheet.jpg` and play every export with audio. Read Gemini's report; the model report is evidence, not a guarantee.
- Fix unreadable/cropped captions, mismatched reactions, missing punchlines, malformed food/hands, clipped voices, or excessive speech speed. Re-render for timing/text fixes before buying another take.
- The code checks resolution, duration, codecs, caption boundaries, voice timing, and full-file decoding. Preserve the resulting `render.json`.
- Export H.264/AAC MP4, 1080×1920, 30 fps; clearly identify the 720×1280 generated source resolution. Include SRT voice subtitles, post text, cover, and local review gallery.
- Keep source provenance and provider receipts. Record whether Gemini used agentic or standard video understanding. Mark the synthetic actors/voice in the handoff, and note the AI-content disclosure needed when posting realistic generated footage.
- Creating files is within the production task. Publishing or messaging people requires the user's instruction.

## Common fixes

- Apify storage downloads can require the Apify bearer token. Send it only to `api.apify.com`, never to unrelated media hosts.
- A slow generation is not a failed generation. Resume the saved task instead of submitting duplicates.
- FFmpeg builds on macOS may omit `drawtext`/`subtitles`; this pipeline uses transparent Pillow caption layers and does not require those filters.
- If a voice needs more than 1.35× speed to fit, shorten the line or adjust its slot.
- The brand logo and fonts are shared in `production/brand`. Font license is included alongside the files.
