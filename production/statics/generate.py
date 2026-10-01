#!/usr/bin/env python3
"""Generate the BLOB visuals listed in concepts.json over Cloudflare Workers AI.

Reuses concept.py (API call, retries, response unwrapping) and char/character.py
(the on-model prompt lock) from the image tools folder; FEEDME_IMAGE_TOOLS points to it, and its
.env holds the Cloudflare credentials (never copied here). Only the character is generated;
all text is typeset later by compose.py, never inside the image prompt.

    FEEDME_IMAGE_TOOLS=~/path/to/image-tools python3 generate.py            # missing visuals only
    FEEDME_IMAGE_TOOLS=~/path/to/image-tools python3 generate.py --dry-run  # print prompts, spend nothing
"""
import argparse, hashlib, json, os, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
if not os.environ.get("FEEDME_IMAGE_TOOLS"):
    sys.exit("Set FEEDME_IMAGE_TOOLS to the folder that holds concept.py and char/character.py")
IMAGE_WS = Path(os.environ["FEEDME_IMAGE_TOOLS"]).expanduser().resolve()
sys.path[:0] = [str(IMAGE_WS), str(IMAGE_WS / "char")]
import concept    # noqa: E402
import character  # noqa: E402

MODEL_KEY = "nano"            # the only model that takes the reference sheet
ASPECT, SIZE = "9:16", "2K"
MAX_NEW = 6                   # hard cap on paid calls per run
OUT = HERE / "visuals"
MANIFEST = HERE / "generation-manifest.json"

BACKGROUND = "Flat warm cream #FCF1D4 background, no texture."
COMPOSITION = ("Composition for a vertical 9:16 advert: the figure is centred horizontally "
               "in the lower half of the frame and occupies about 40% of the image height. "
               "The entire upper 45% of the image is empty flat background. Generous empty "
               "margin on every side; nothing touches the edges.")

sha = lambda b: hashlib.sha256(b).hexdigest()


def prompt_for(v):
    p = character.build_prompt(v["pose"], v["eyes"], v["mouth"], v["framing"], v["glyphs"], v["props"])
    assert "Flat #EAEAE5 background, no texture." in p, "character.py invariant changed"
    return p.replace("Flat #EAEAE5 background, no texture.", BACKGROUND) + " " + COMPOSITION


class Fatal(Exception):
    pass


def generate(vid, v, acct, token, sheet_uri, sheet_sha):
    prompt = prompt_for(v)
    payload = concept.build_input(MODEL_KEY, prompt, [sheet_uri], ASPECT, SIZE, "png", False)
    t0 = time.time()
    resp = concept.ai_run(acct, token, concept.MODELS[MODEL_KEY], payload)
    urls, errors = concept.extract_urls(resp)
    if any("insufficient balance" in e.lower() for e in errors):
        raise Fatal("Cloudflare AI Gateway: insufficient balance. Top up before rerunning.")
    if not urls:
        raise RuntimeError(f"{vid}: {'; '.join(errors) or 'no image'}")
    path = concept.save_image(urls[0], str(OUT / vid), fallback_ext=".jpg")
    blob = path.read_bytes()
    return {
        "asset_id": vid, "path": str(path.relative_to(HERE)), "sha256": sha(blob),
        "provider": "cloudflare-workers-ai", "model": concept.MODELS[MODEL_KEY],
        "aspect": ASPECT, "size": SIZE, "prompt": prompt, "prompt_sha256": sha(prompt.encode()),
        "reference": {"path": "char/ref/source-sheet.png", "sha256": sheet_sha},
        "seconds": round(time.time() - t0, 1), "is_ai": True,
        "cost": {"amount": None, "note": "token cannot read AI Gateway; check the dashboard"},
        "human_review": "pending", "created_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--only")
    a = ap.parse_args()
    spec = json.loads((HERE / "concepts.json").read_text())
    visuals = {k: v for k, v in spec["visuals"].items() if not a.only or k == a.only}
    if a.dry_run:
        for k, v in visuals.items():
            print(f"--- {k}\n{prompt_for(v)}\n")
        return
    OUT.mkdir(exist_ok=True)
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {"outputs": [], "failures": []}
    todo = [k for k in visuals if not list(OUT.glob(f"{k}.*"))]
    if len(todo) > MAX_NEW:
        sys.exit(f"{len(todo)} new generations exceed the cap of {MAX_NEW}")
    if not todo:
        print("all visuals cached"); return
    acct, token = concept.load_env()
    sheet = character.SHEET.read_bytes()
    sheet_uri, sheet_sha = concept.to_data_uri(character.SHEET), sha(sheet)
    print(f"generating {len(todo)}: {', '.join(todo)}", flush=True)
    abort = False
    with ThreadPoolExecutor(max_workers=2) as pool:
        futs = {k: pool.submit(generate, k, visuals[k], acct, token, sheet_uri, sheet_sha) for k in todo}
        for k, f in futs.items():
            try:
                rec = f.result()
                manifest["outputs"] = [o for o in manifest["outputs"] if o["asset_id"] != k] + [rec]
                print(f"  ok {k} ({rec['seconds']}s)", flush=True)
            except Fatal as e:
                abort = True
                manifest["failures"].append({"asset_id": k, "error": str(e)})
                print(f"  FATAL {e}", flush=True)
            except Exception as e:
                manifest["failures"].append({"asset_id": k, "error": str(e)[:300]})
                print(f"  failed {k}: {e}", flush=True)
    MANIFEST.write_text(json.dumps(manifest, indent=2))
    if abort:
        sys.exit(1)


if __name__ == "__main__":
    main()
