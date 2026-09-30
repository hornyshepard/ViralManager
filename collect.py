"""Collect food meme TikToks with Apify and build a standalone HTML gallery."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path

from apify_client import ApifyClient

from render import render_gallery

ROOT = Path(__file__).parent
DATA_FILE = ROOT / "food_memes.json"
HTML_FILE = ROOT / "food_memes.html"


def load_token() -> str:
    token = os.environ.get("APIFY_API_KEY")
    if token:
        return token
    env_file = ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text().splitlines():
            if line.strip().startswith("APIFY_API_KEY="):
                return line.split("=", 1)[1].strip().strip('"\'')
    raise SystemExit("Set APIFY_API_KEY in .env or the environment")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--hashtags", nargs="+", default=["foodmemes", "cookingmemes"])
    parser.add_argument("--per-tag", type=int, default=50)
    parser.add_argument("--render-only", action="store_true", help="Rebuild HTML from saved JSON")
    parser.add_argument("--run-id", help="Use an existing Apify run instead of starting a new one")
    args = parser.parse_args()

    if args.render_only:
        payload = json.loads(DATA_FILE.read_text())
    else:
        if args.per_tag < 1:
            parser.error("--per-tag must be positive")
        client = ApifyClient(load_token())
        run_input = {
            "hashtags": [tag.lstrip("#") for tag in args.hashtags],
            "resultsPerPage": args.per_tag,
            "maxFollowersPerProfile": 0,
            "maxFollowingPerProfile": 0,
            "commentsPerPost": 0,
            "topLevelCommentsPerPost": 0,
            "maxRepliesPerComment": 0,
            "proxyCountryCode": "None",
        }
        if args.run_id:
            print(f"Fetching existing run {args.run_id}...", flush=True)
            run = client.run(args.run_id).get()
        else:
            print(f"Running clockworks/tiktok-scraper for {', '.join(run_input['hashtags'])}...", flush=True)
            run = client.actor("clockworks/tiktok-scraper").call(run_input=run_input)
        if not run or run.status != "SUCCEEDED":
            raise SystemExit(f"Actor did not succeed: {run.status if run else 'no run returned'}")
        items = list(client.dataset(run.default_dataset_id).iterate_items())
        payload = {
            "collected_at": datetime.now(timezone.utc).isoformat(),
            "actor": "clockworks/tiktok-scraper",
            "input": run_input,
            "run_id": run.id,
            "dataset_id": run.default_dataset_id,
            "items": items,
        }
        DATA_FILE.write_text(json.dumps(payload, ensure_ascii=False, indent=2))
        print(f"Saved {len(items)} results to {DATA_FILE.name}")

    HTML_FILE.write_text(render_gallery(payload), encoding="utf-8")
    print(f"Open {HTML_FILE}")


if __name__ == "__main__":
    main()
