#!/usr/bin/env python3
"""Paid step: whole-video character replacement with Pruna's p-video-replace (or p-video-animate) on Cloudflare (our key).
The source video gives the motion, timing, camera, scene and sound; 1-3 photos give who appears instead.
About 0.03 USD per second at 720p, 0.06 at 1080p (Cloudflare model page, 8 Oct 2026). Get a yes first.

  replace_video.py SOURCE.mp4 OUT.mp4 [--persona pink-buzzcut-man] [--instruction "..."] [--resolution 720p]
                   [--refs a.jpg,b.jpg,c.jpg] [--seed N] [--dry]

The safety checker stays on: never pass disable_safety_checker.
"""
import argparse, base64, hashlib, io, json, os, re, secrets, shutil, subprocess, sys, time, urllib.request
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _gate  # Vetto's money gate: the brand's cap before the call, the cost after it

# The team's Vetto folder (characters, studio jobs, taste log, engine/.env): VETTO_HOME, else the main checkout on
# Dumitru's Mac, else the folder you run from. Never this skill's own folder: skills may be read from a clean copy.
_MAC = "/Users/dumitrubabara/Downloads/ViralManager"
ROOT = os.path.abspath(os.path.expanduser(os.environ.get("VETTO_HOME") or (_MAC if os.path.isdir(_MAC) else os.getcwd())))


def load_env():
    """Keys from the environment first, then from VETTO_ENV_FILE, ~/.vetto/config.env or $VETTO_HOME/engine/.env. Never printed."""
    vals = {}
    path = os.path.expanduser(os.environ.get("VETTO_ENV_FILE") or "~/.vetto/config.env")
    if not os.path.exists(path):
        path = f"{ROOT}/engine/.env"
    if os.path.exists(path):
        for line in open(path):
            if re.match(r"^[A-Z_]+=", line):
                k, v = line.split("=", 1)
                vals[k] = v.strip().strip('"')
    vals.update({k: v for k, v in os.environ.items() if k.startswith(("CLOUDFLARE_", "REPLICATE_")) or k == "PUBLIC_BASE_URL"})
    vals.setdefault("REPLICATE_API_KEY", vals.get("REPLICATE_API_TOKEN", ""))   # Replicate calls it a token
    return vals
PERSONA_DIR = f"{ROOT}/system/characters/frank-mey"  # the approved sheet (system/characters/frank-mey/character.json, sources)
MODELS = {"replace": "pruna/p-video-replace", "animate": "pruna/p-video-animate"}
RATE = {"720p": 0.03, "1080p": 0.06}

PERSONAS = {
    "pink-buzzcut-man": {
        # Face close-up, full body from the front (crop of the approved realistic sheet), waist-up in real light.
        "refs": ["face.jpg", "full.jpg", "waist.jpg"],
        "who": "the man in the reference images: about 25, normal build, a very short natural dusty-pink buzzcut, a long "
               "prominent nose, light stubble, wearing his pale-blue boxy jacket open over a white T-shirt, washed black "
               "baggy jeans and chunky white sneakers; no sunglasses, no jewellery",
    },
}

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("source"); p.add_argument("out")
p.add_argument("--persona", default="pink-buzzcut-man", choices=sorted(PERSONAS))
p.add_argument("--refs", help="comma-separated photos instead of the persona's (max 3)")
p.add_argument("--instruction", help="extra placement instruction; a default that keeps the scene is used otherwise")
p.add_argument("--resolution", default="720p", choices=sorted(RATE))
p.add_argument("--seed", type=int)
p.add_argument("--mode", default="replace", choices=sorted(MODELS),
               help="replace: people from the photos put into the source scene; animate: ONE photo (ideally a finished frame "
               "of this same scene with him in it) animated with the source motion; the face tends to stay steadier")
p.add_argument("--dry", action="store_true")
_gate.add_brand(p)
a = p.parse_args()

persona = PERSONAS[a.persona]
refs = [os.path.abspath(r) for r in a.refs.split(",")] if a.refs else [f"{PERSONA_DIR}/{r}" for r in persona["refs"]]
instruction = a.instruction or (
    f"Replace the person in the video with {persona['who']}. Keep every movement, the timing, the facial expressions, the "
    "camera, the place, the weather, the light and the sound exactly as in the source video; he is affected by the "
    "weather and light exactly like the original person (wet in rain, the same shadows). Only the person changes.")
dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", a.source],
                           capture_output=True, text=True, check=True).stdout)
est = dur * RATE[a.resolution]
print(f"{os.path.basename(a.source)}: {dur:.1f} s at {a.resolution}, estimate {est:.2f} USD\nrefs: {[os.path.basename(r) for r in refs]}\n{instruction}\n")
if a.dry:
    sys.exit()


def img_uri(path):
    im = Image.open(path).convert("RGB"); im.thumbnail((1536, 1536))
    buf = io.BytesIO(); im.save(buf, "JPEG", quality=92)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def urls(o):
    if isinstance(o, str):
        if o.startswith("https://"): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from urls(v)
    elif isinstance(o, list):
        for v in o: yield from urls(v)


MODEL = MODELS[a.mode]
env = load_env()
# Requests above about 6.5 MB failed with "property input is required" (9 Oct 2026), so the video goes as a URL:
# served from the engine's public /static folder under a random name for the length of the call, then deleted.
hosted = f"{ROOT}/engine/public/tmp-swap-{secrets.token_hex(16)}.mp4"
shutil.copyfile(a.source, hosted)
inp = {"video": f"{env['PUBLIC_BASE_URL'].rstrip('/')}/static/{os.path.basename(hosted)}",
       "resolution": a.resolution, "save_audio": True, "instruction_prompt": instruction}
if a.mode == "replace":
    inp["images"] = [img_uri(r) for r in refs]
else:
    inp["image"] = img_uri(refs[0])
if a.seed is not None:
    inp["seed"] = a.seed
req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{env['CLOUDFLARE_ACCOUNT_ID']}/ai/run",
                             data=json.dumps({"model": MODEL, "input": inp}).encode(),
                             headers={"authorization": f"Bearer {env['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
t0 = time.time()


def call():
    try:
        url = _gate.cf_run(_gate.vetto_cost(ROOT), req, 1200)
    finally:
        os.remove(hosted)
    return urllib.request.urlopen(url, timeout=300).read()


data = _gate.run(a, ROOT, est, f"{os.path.basename(a.source)} video {a.mode} {dur:.1f} s ({MODEL})", call)
open(a.out, "wb").write(data)
_gate.made(a, ROOT, a.out)   # the piece in Vetto: its file, generated
entry = {"file": os.path.basename(a.out), "kind": f"video {a.mode}", "source": os.path.basename(a.source), "persona": a.persona,
         "provider": "cloudflare-workers-ai", "model": MODEL, "resolution": a.resolution, "refs": [os.path.basename(r) for r in refs],
         "instruction": instruction, "estimate_usd": round(est, 2), "output_sha256": hashlib.sha256(data).hexdigest(),
         "seconds": round(time.time() - t0), "is_ai": True, "human_review": "pending"}
mf = os.path.join(os.path.dirname(os.path.abspath(a.out)), "swap.manifest.json")
prev = json.load(open(mf))["outputs"] if os.path.exists(mf) else []
json.dump({"outputs": [x for x in prev if x["file"] != entry["file"]] + [entry]}, open(mf, "w"), indent=2)
print(a.out, entry["seconds"], "s")
