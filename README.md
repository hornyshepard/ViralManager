# Food meme template finder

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
