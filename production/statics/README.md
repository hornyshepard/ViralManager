# Static ads

Static ads built from `concepts.json`. Each ad combines:
- the BLOB character, generated on-model with the reference sheet;
- the transparent food stickers;
- text typeset locally in the FeedMe fonts and colours.

The image model never writes text.

| Step | Command | Cost |
|---|---|---|
| Character visuals | `FEEDME_IMAGE_TOOLS=<folder with concept.py and char/> python3 generate.py` | Paid (Cloudflare Workers AI, `google/nano-banana-pro`, about 30–40 s per image). Missing visuals only, at most 6 per run. Stops at the first "insufficient balance". |
| Prompts only | `… python3 generate.py --dry-run` | Free |
| Typeset ads | `FEEDME_FOOD_STICKERS=<folder with the food PNGs> python3 compose.py` | Free |

Each ad is exported in two formats into `exports/`, named with the slip-box convention (`fm-{sprint}-{concept}-{variant}-{angle}-{hook}`):
- `_9x16`: 1080×1920 for TikTok, Reels and Stories. Text stays inside the platform safe zone.
- `_4x5`: 1080×1350 for the Meta feed.

How `concepts.json` is built:
- Every concept is a pair of variants that changes **one** variable, following `creative/3-question/question-hypothesis.md`: c1 and c2 test the hook, c3 tests the visual.
- Copy uses only the verified features, following `creative/4-create/create-claims.md`.
- The wordmark is a typeset placeholder. Replace it with the real logo before publishing.

`generation-manifest.json` keeps the provenance for every generated visual:
- model and prompt, with its hash;
- the reference sheet's hash and the output hash;
- generation time;
- `is_ai: true`;
- `human_review: pending`.

`visuals/` and `exports/` stay local, like `production/exports/`.

Requires Python 3.9+ with Pillow, NumPy and SciPy.
