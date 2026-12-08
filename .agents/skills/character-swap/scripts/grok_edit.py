#!/usr/bin/env python3
"""Paid step: whole-video character replacement by EDITING the source with xAI Grok Imagine Video on Cloudflare
(our key, unified billing). The edit keeps the source's real motion (hands, timing, camera); reference photos
(the persona's anchor frames from this same video, plus a face close-up) say who he is. 0.07 USD/s at 720p,
0.05 at 480p, at most 15 s per call. Get a yes first.

  grok_edit.py SOURCE.mp4 OUT.mp4 --ref a.jpg --ref b.jpg ... --prompt "..." [--start 0 --end 13.3] [--dry]

The model takes media only as web URLs: the files are served from the engine's public /static folder
(PUBLIC_BASE_URL) under random names for the length of the call and deleted right after. The source's sound is put
back on the result from t=0.
"""
import argparse, hashlib, json, os, re, secrets, shutil, subprocess, sys, tempfile, time, urllib.request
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
PUBLIC = f"{ROOT}/engine/public"
MODEL = "xai/grok-imagine-video"
RATE = {"480p": 0.05, "720p": 0.07}

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("source"); p.add_argument("out")
p.add_argument("--ref", action="append", default=[], help="reference photo (max 10)")
p.add_argument("--prompt", required=True)
p.add_argument("--start", type=float, default=0.0); p.add_argument("--end", type=float)
p.add_argument("--resolution", default="720p", choices=sorted(RATE))
p.add_argument("--dry", action="store_true")
_gate.add_brand(p)
a = p.parse_args()

full = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", a.source],
                            capture_output=True, text=True, check=True).stdout)
end = a.end if a.end is not None else full
dur = end - a.start
if dur > 15:
    sys.exit(f"{dur:.1f} s is longer than the 15 s the model takes; cut it with --start/--end")
est = dur * RATE[a.resolution]
print(f"{os.path.basename(a.source)} {a.start:.2f}-{end:.2f} s, {a.resolution}, estimate {est:.2f} USD, refs {[os.path.basename(r) for r in a.ref]}\n{a.prompt}\n")
if a.dry:
    sys.exit()

env = load_env()
base = env["PUBLIC_BASE_URL"].rstrip("/")
tmp = tempfile.mkdtemp()
clip = f"{tmp}/clip.mp4"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(a.start), "-t", str(dur), "-i", a.source, "-c:v", "libx264", "-crf", "16",
                "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", clip], check=True)
hosted = []


def host(path, ext):
    name = f"tmp-swap-{secrets.token_hex(16)}.{ext}"
    if ext == "jpg":
        im = Image.open(path).convert("RGB"); im.thumbnail((1536, 1536)); im.save(f"{PUBLIC}/{name}", quality=92)
    else:
        shutil.copyfile(path, f"{PUBLIC}/{name}")
    hosted.append(f"{PUBLIC}/{name}")
    return f"{base}/static/{name}"


def call():
  try:
    inp = {"_operation": "edit", "prompt": a.prompt, "resolution": a.resolution, "video": {"url": host(clip, "mp4")}}
    if a.ref:
        inp["reference_images"] = [{"url": host(r, "jpg")} for r in a.ref]
    req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{env['CLOUDFLARE_ACCOUNT_ID']}/ai/run",
                                 data=json.dumps({"model": MODEL, "input": inp}).encode(),
                                 headers={"authorization": f"Bearer {env['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
    url = _gate.cf_run(_gate.vetto_cost(ROOT), req, 1800)
  finally:
    for f in hosted:
        os.remove(f)
  return urllib.request.urlopen(url, timeout=300).read()


t0 = time.time()
got = _gate.run(a, ROOT, est, f"{os.path.basename(a.source)} grok edit {dur:.1f} s ({MODEL})", call)


def urls(o):
    if isinstance(o, str):
        if o.startswith("https://"): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from urls(v)
    elif isinstance(o, list):
        for v in o: yield from urls(v)


raw = a.out.rsplit(".", 1)[0] + "-raw.mp4"
open(raw, "wb").write(got)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw, "-i", clip, "-map", "0:v", "-map", "1:a?", "-c:v", "copy", "-c:a", "copy",
                "-shortest", "-movflags", "+faststart", a.out], check=True)
data = open(a.out, "rb").read()
_gate.made(a, ROOT, a.out)   # the piece in Vetto: its file, generated
entry = {"file": os.path.basename(a.out), "raw": os.path.basename(raw), "kind": "grok edit", "source": os.path.basename(a.source),
         "span_s": [a.start, end], "provider": "cloudflare-workers-ai", "model": MODEL, "resolution": a.resolution,
         "refs": [os.path.basename(r) for r in a.ref], "prompt": a.prompt, "estimate_usd": round(est, 2),
         "output_sha256": hashlib.sha256(data).hexdigest(), "seconds": round(time.time() - t0), "is_ai": True, "human_review": "pending"}
mf = os.path.join(os.path.dirname(os.path.abspath(a.out)), "swap.manifest.json")
prev = json.load(open(mf))["outputs"] if os.path.exists(mf) else []
json.dump({"outputs": [x for x in prev if x["file"] != entry["file"]] + [entry]}, open(mf, "w"), indent=2)
print(a.out, entry["seconds"], "s")
