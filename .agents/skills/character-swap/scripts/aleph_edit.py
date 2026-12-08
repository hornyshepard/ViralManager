#!/usr/bin/env python3
"""Paid step: whole-video character replacement by EDITING the source video with Runway Aleph 2 on Cloudflare (our
key). The source keeps its real motion (hands, fingers, timing, camera); timed anchor frames, made with the frame
flow, pin who he is at those moments, so the face stays the same. About 0.336 USD per second. Get a yes first.

  aleph_edit.py SOURCE.mp4 OUT.mp4 --anchor a.jpg@0.1 --anchor b.jpg@3.9 [--start 0 --end 5] --prompt "..." [--dry]

--anchor  IMAGE@SECONDS in the SOURCE timeline (shifted by --start automatically); up to 5.
The output gets the source's own sound back for the same span (Aleph returns the picture only or re-encodes it).
"""
import argparse, base64, hashlib, io, json, os, re, subprocess, sys, tempfile, time, urllib.request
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
MODEL = "runwayml/aleph-2"
RATE = 0.336

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("source"); p.add_argument("out")
p.add_argument("--anchor", action="append", default=[], help="IMAGE@SECONDS (source timeline)")
p.add_argument("--start", type=float, default=0.0); p.add_argument("--end", type=float)
p.add_argument("--prompt", required=True); p.add_argument("--seed", type=int)
p.add_argument("--dry", action="store_true")
_gate.add_brand(p)
a = p.parse_args()
if len(a.prompt) > 1000:
    sys.exit(f"prompt is {len(a.prompt)} characters; Aleph takes at most 1000")
if len(a.anchor) > 5:
    sys.exit("Aleph takes at most 5 anchors")

full = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", a.source],
                            capture_output=True, text=True, check=True).stdout)
end = a.end if a.end is not None else full
dur = end - a.start
anchors = []
for spec in a.anchor:
    path, sec = spec.rsplit("@", 1)
    t = float(sec) - a.start
    if not 0 <= t <= dur:
        sys.exit(f"anchor {spec} is outside the cut {a.start}-{end}")
    anchors.append((os.path.abspath(path), round(t, 3)))
print(f"{os.path.basename(a.source)} {a.start:.2f}-{end:.2f} s ({dur:.1f} s), estimate {dur * RATE:.2f} USD, "
      f"anchors {[(os.path.basename(x), t) for x, t in anchors]}\n{a.prompt}\n")
if a.dry:
    sys.exit()

tmp = tempfile.mkdtemp()
clip = f"{tmp}/clip.mp4"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(a.start), "-t", str(dur), "-i", a.source, "-c:v", "libx264", "-crf", "16",
                "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", clip], check=True)


def img_uri(path):
    im = Image.open(path).convert("RGB"); im.thumbnail((1080, 1920))
    buf = io.BytesIO(); im.save(buf, "JPEG", quality=92)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def urls(o):
    if isinstance(o, str):
        if o.startswith("https://"): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from urls(v)
    elif isinstance(o, list):
        for v in o: yield from urls(v)


inp = {"prompt": a.prompt, "video_uri": "data:video/mp4;base64," + base64.b64encode(open(clip, "rb").read()).decode(),
       "duration": round(dur, 2)}
if anchors:
    inp["keyframes"] = [{"uri": img_uri(x), "seconds": t} for x, t in anchors]
if a.seed is not None:
    inp["seed"] = a.seed
env = load_env()
req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{env['CLOUDFLARE_ACCOUNT_ID']}/ai/run",
                             data=json.dumps({"model": MODEL, "input": inp}).encode(),
                             headers={"authorization": f"Bearer {env['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
t0 = time.time()
got = _gate.run(a, ROOT, dur * RATE, f"{os.path.basename(a.source)} aleph edit {dur:.1f} s ({MODEL})",
                lambda: urllib.request.urlopen(_gate.cf_run(_gate.vetto_cost(ROOT), req, 1800), timeout=300).read())
raw = f"{tmp}/aleph.mp4"
open(raw, "wb").write(got)
keep_raw = a.out.rsplit(".", 1)[0] + "-raw.mp4"
subprocess.run(["cp", raw, keep_raw], check=True)
# Picture from Aleph, sound from the source cut, from t=0.
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw, "-i", clip, "-map", "0:v", "-map", "1:a?", "-c:v", "copy", "-c:a", "copy",
                "-shortest", "-movflags", "+faststart", a.out], check=True)
data = open(a.out, "rb").read()
_gate.made(a, ROOT, a.out)   # the piece in Vetto: its file, generated
entry = {"file": os.path.basename(a.out), "raw": os.path.basename(keep_raw), "kind": "aleph edit", "source": os.path.basename(a.source),
         "span_s": [a.start, end], "provider": "cloudflare-workers-ai", "model": MODEL,
         "anchors": [{"file": os.path.basename(x), "seconds": t} for x, t in anchors], "prompt": a.prompt,
         "estimate_usd": round(dur * RATE, 2), "output_sha256": hashlib.sha256(data).hexdigest(),
         "seconds": round(time.time() - t0), "is_ai": True, "human_review": "pending"}
mf = os.path.join(os.path.dirname(os.path.abspath(a.out)), "swap.manifest.json")
prev = json.load(open(mf))["outputs"] if os.path.exists(mf) else []
json.dump({"outputs": [x for x in prev if x["file"] != entry["file"]] + [entry]}, open(mf, "w"), indent=2)
print(a.out, entry["seconds"], "s")
