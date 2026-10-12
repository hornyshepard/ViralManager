#!/usr/bin/env python3
"""Paid step of a remake with no real person in any input: Seedance 2.0 (Cloudflare) animates between a first and a last frame following written beats.
  remake.py --first A.jpg --last B.jpg --duration 7 --aspect 4:3 --out OUT.mp4 --prompt-file p.txt [--model mini|fast|full] [--resolution 720p] [--camera-fixed] [--dry]
Rates (Cloudflare, non-video input, 720p): mini 0.09, fast 0.12, full 0.15 USD/s. The last frame shows an AI character, so the virtual-avatar route is on."""
import argparse, base64, hashlib, io, json, os, re, sys, time, urllib.request
from PIL import Image
ROOT = "/Users/dumitrubabara/Downloads/ViralManager"
MODELS = {"mini": ("bytedance/seedance-2.0-mini", 0.09), "fast": ("bytedance/seedance-2.0-fast", 0.12), "full": ("bytedance/seedance-2.0", 0.15)}
p = argparse.ArgumentParser(); p.add_argument("--first", required=True); p.add_argument("--last"); p.add_argument("--duration", type=int, required=True)
p.add_argument("--aspect", default="9:16"); p.add_argument("--out", required=True); p.add_argument("--prompt-file", required=True); p.add_argument("--model", default="mini", choices=MODELS)
p.add_argument("--resolution", default="720p"); p.add_argument("--camera-fixed", action="store_true"); p.add_argument("--dry", action="store_true"); a = p.parse_args()
model, rate = MODELS[a.model]; prompt = open(a.prompt_file).read().strip(); est = a.duration * rate
print(f"{a.model} ({model}): {a.duration} s at {a.resolution}, {a.aspect}, estimate {est:.2f} USD, prompt {len(prompt)} characters (limit 2000)\n{prompt}\n")
if len(prompt) > 2000: sys.exit("prompt too long")
if a.dry: sys.exit()
def uri(path):
    im = Image.open(path).convert("RGB"); im.thumbnail((1440, 1440)); b = io.BytesIO(); im.save(b, "JPEG", quality=92); return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()
def urls(o):
    if isinstance(o, str):
        if o.startswith("https://"): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from urls(v)
    elif isinstance(o, list):
        for v in o: yield from urls(v)
inp = {"prompt": prompt, "image": uri(a.first), "duration": a.duration, "resolution": a.resolution, "aspect_ratio": a.aspect, "fps": 24, "camera_fixed": a.camera_fixed,
       "generate_audio": False, "watermark": False, "use_virtual_avatar": True}
if a.last: inp["last_frame_image"] = uri(a.last)
env = {}
for line in open(f"{ROOT}/engine/.env"):
    if re.match(r"^[A-Z_]+=", line): k, v = line.split("=", 1); env[k] = v.strip()
sys.path.insert(0, ROOT)
req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{env['CLOUDFLARE_ACCOUNT_ID']}/ai/run", data=json.dumps({"model": model, "input": inp}).encode(),
                             headers={"authorization": f"Bearer {env['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
t0 = time.time()
try: body = json.load(urllib.request.urlopen(req, timeout=900))
except urllib.error.HTTPError as err: sys.exit("FAILED HTTP %s: %s" % (err.code, re.sub(r"https?://[^ ]+", "[url]", err.read().decode())[:600]))
url = next(urls(body.get("result", body)), None)
if body.get("success") is False or not url: sys.exit("FAILED: " + json.dumps(body)[:600])
data = urllib.request.urlopen(url, timeout=300).read(); open(a.out, "wb").write(data)
mf = os.path.join(os.path.dirname(os.path.abspath(a.out)), "manifest-calls.json"); prev = json.load(open(mf)) if os.path.exists(mf) else []
prev.append({"step": "remake clip", "file": os.path.basename(a.out), "model": model, "duration_s": a.duration, "resolution": a.resolution, "aspect": a.aspect, "usd_estimate": round(est, 2),
             "first_frame": os.path.basename(a.first), "last_frame": os.path.basename(a.last) if a.last else None, "prompt": prompt, "prompt_sha256": hashlib.sha256(prompt.encode()).hexdigest(),
             "output_sha256": hashlib.sha256(data).hexdigest(), "seconds": round(time.time() - t0), "is_ai": True, "human_review": "pending"})
json.dump(prev, open(mf, "w"), indent=2); print(a.out, round(time.time() - t0), "s")
