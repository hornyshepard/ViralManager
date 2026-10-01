# ViralManager

FeedMe's content system. It finds what spreads, turns it into original concepts, produces them, publishes, measures and learns. People approve at every gate.

## Repository map

| Path | What it is | Start here |
|---|---|---|
| `engine/` | The FeedMe Engine web app: Radar, Brand brain, Sprints, Gates, Lab, Drops, Learnings, Knowledge | [engine/README.md](engine/README.md) |
| `creative/` | The creative slip-box: the atomic notes the engine and agents write with | [creative/00-index.md](creative/00-index.md) |
| `system/` | Spec, audit, integration plan, TikTok app review, the system ledger | [system/INTEGRATION-PLAN.md](system/INTEGRATION-PLAN.md) |
| `production/` | Produced content: brand fonts, static ads, source analysis, early remixes (research only, never posted; see APP-SPEC §10) | [production/statics/README.md](production/statics/README.md) |
| `.agents/skills/` | Agent workflows: `feedme-creative` (ideas to static ads) and `feedme-video-production` (Runway videos) | [feedme-creative](.agents/skills/feedme-creative/SKILL.md) |
| `make_videos.py`, `campaign.json`, `PRODUCTION.md`, `tests/` | The video pipeline command, the first five-video campaign and its tests. The `video_pipeline/` package they import is not in the repository yet | [PRODUCTION.md](PRODUCTION.md) |
| `collect.py`, `render.py`, `food_memes.*`, `IDEAS.md` | The meme research snapshot from Apify, and the first five ideas | [Meme research](#meme-research) |

## Creative slip-box

[creative/](creative/00-index.md) holds the rules for ideas, concepts, Iterate ×5, scripts, campaign lines and tests. They are atomic, linked notes, arranged as Capture → Explain → Question → Create → Refine → Connect.
- The engine injects them into every Claude generation and enforces their vocabularies.
- Agents use them through [.agents/skills/feedme-creative/SKILL.md](.agents/skills/feedme-creative/SKILL.md).
- Static ads (character, food stickers, local typesetting) are in [production/statics/](production/statics/README.md).
- Where each idea came from is in [creative/SOURCES.md](creative/SOURCES.md).

## Produced Feed Me videos

Open the [five-video review gallery](production/exports/index.html). Each original video has an MP4, cover, voice subtitles, and posting caption. See [PRODUCTION.md](PRODUCTION.md) for scripts, provenance, costs, quality checks, and rerun instructions. The reusable agent skill is [.agents/skills/feedme-video-production/SKILL.md](.agents/skills/feedme-video-production/SKILL.md).

```sh
.venv/bin/python make_videos.py status
.venv/bin/python make_videos.py all --workers 2
```

Completed generation assets are cached. To adjust captions or timing, edit `campaign.json` and run `make_videos.py render`; this does not buy another video generation.

## Meme research

Open [food_memes.html](food_memes.html) in a browser. It contains a snapshot of TikTok videos collected from `#foodmemes` and `#cookingmemes`, with covers, click-to-play embeds, performance metrics, sorting, search, and every raw Apify field under **All scraped data**. The full dataset is in [food_memes.json](food_memes.json).

To refresh the report with your `APIFY_API_KEY` in `.env`:

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python collect.py
```

You can choose tags and a per-tag limit with `--hashtags foodmemes cookingmemes --per-tag 50`. Each refresh starts a new Apify run and may incur charges. To rebuild the HTML from the saved dataset without scraping, run `.venv/bin/python collect.py --render-only`.

The template score is a heuristic that weights shares and saves above likes, dampens small samples, and slightly favors videos up to 30 seconds. It does not confirm that a clip can be reused or that its performance was caused by its format. Watch the original and make your own version.
