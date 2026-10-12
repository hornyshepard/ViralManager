#!/usr/bin/env python3
"""Paid step: animate the persona from ONE reference image with the motion and sound of a source video
(Cloudflare pruna/p-video-animate, 0.03 USD/s at 720p). The body shape and the face come from the image, the moves from the video.
  animate_video.py SOURCE.mp4 IMAGE.jpg OUT.mp4 [--instruction "..."] [--seed N] [--resolution 720p] [--dry]
The safety checker stays on."""
import argparse, base64, hashlib, io, json, os, re, subprocess, sys, time, urllib.request
from PIL import Image
ROOT = "/Users/dumitrubabara/Downloads/ViralManager"; MODEL = "pruna/p-video-animate"; RATE = {"720p": 0.03, "1080p": 0.06}
p = argparse.ArgumentParser(); p.add_argument("source"); p.add_argument("image"); p.add_argument("out")
p.add_argument("--instruction"); p.add_argument("--seed", type=int); p.add_argument("--resolution", default="720p", choices=sorted(RATE)); p.add_argument("--dry", action="store_true")
a = p.parse_args()
instruction = a.instruction or ("Animate the man in the reference image so that he performs exactly the same movements as the dancer in the source video, "
    "frame by frame: the same dance steps, the same arm and leg poses, the same timing and the same head movements. He keeps his own slim, normal build, "
    "his own face and his own clothes from the reference image. Same place, same rain, same camera, same sound as in the source video.")
dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", a.source], capture_output=True, text=True, check=True).stdout)
est = dur * RATE[a.resolution]
print(f"{os.path.basename(a.source)} + {os.path.basename(a.image)}: {dur:.1f} s at {a.resolution}, estimate {est:.2f} USD\n{instruction}\n")
if a.dry: sys.exit()
im = Image.open(a.image).convert("RGB"); im.thumbnail((1536, 1536)); buf = io.BytesIO(); im.save(buf, "JPEG", quality=92)
inp = {"video": "data:video/mp4;base64," + base64.b64encode(open(a.source, "rb").read()).decode(), "image": "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode(),
       "resolution": a.resolution, "save_audio": True, "instruction_prompt": instruction}
if a.seed is not None: inp["seed"] = a.seed
env = {}
for line in open(f"{ROOT}/engine/.env"):
    if re.match(r"^[A-Z_]+=", line): k, v = line.split("=", 1); env[k] = v.strip()
req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{env['CLOUDFLARE_ACCOUNT_ID']}/ai/run", data=json.dumps({"model": MODEL, "input": inp}).encode(),
                             headers={"authorization": f"Bearer {env['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
def urls(o):
    if isinstance(o, str):
        if o.startswith("https://"): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from urls(v)
    elif isinstance(o, list):
        for v in o: yield from urls(v)
t0 = time.time()
try: body = json.load(urllib.request.urlopen(req, timeout=1200))
except urllib.error.HTTPError as err: sys.exit(f"FAILED HTTP {err.code}: {err.read().decode()[:700]}")
url = next(urls(body.get("result", body)), None)
if body.get("success") is False or not url: sys.exit(f"FAILED: {json.dumps(body)[:700]}")
data = urllib.request.urlopen(url, timeout=300).read(); open(a.out, "wb").write(data)
entry = {"file": os.path.basename(a.out), "kind": "video animate", "source": os.path.basename(a.source), "image": os.path.basename(a.image), "provider": "cloudflare-workers-ai", "model": MODEL,
         "resolution": a.resolution, "seed": a.seed, "instruction": instruction, "estimate_usd": round(est, 2), "output_sha256": hashlib.sha256(data).hexdigest(),
         "seconds": round(time.time() - t0), "is_ai": True, "human_review": "pending"}
mf = os.path.join(os.path.dirname(os.path.abspath(a.out)), "swap.manifest.json")
prev = json.load(open(mf))["outputs"] if os.path.exists(mf) else []
json.dump({"outputs": [x for x in prev if x["file"] != entry["file"]] + [entry]}, open(mf, "w"), indent=2)
print(a.out, entry["seconds"], "s")
