# Paid step of the remake (no real person in any input): Seedance 2.0 on Cloudflare animates our persona between two
# finished key frames (first frame -> last frame) following written beats. About 0.15 USD per second at 720p.
# Usage: python3 remake_clip.py --first A.jpg --last B.jpg --duration 4 --tag s2 --prompt-file s2.txt [--resolution 720p] [--dry]
import argparse, base64, hashlib, io, json, os, re, sys, time, urllib.request
from PIL import Image

ROOT = "/Users/dumitrubabara/Downloads/ViralManager"
DIR = os.path.dirname(os.path.abspath(__file__))
MODEL = "bytedance/seedance-2.0"
RATE = {"480p": 0.07, "720p": 0.15, "1080p": 0.37}  # USD per second without video input (Cloudflare model page, 8 Oct 2026)

p = argparse.ArgumentParser()
p.add_argument("--first", required=True); p.add_argument("--last")
p.add_argument("--duration", type=int, required=True); p.add_argument("--tag", required=True)
p.add_argument("--prompt-file", required=True); p.add_argument("--resolution", default="720p")
p.add_argument("--dry", action="store_true")
a = p.parse_args()
prompt = open(a.prompt_file).read().strip()

def uri(path):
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

est = a.duration * RATE[a.resolution]
print(f"{a.tag}: {a.duration} s at {a.resolution}, estimate {est:.2f} USD\n{prompt}\n")
if a.dry: sys.exit()

# The key frames show an AI persona, not a real person: the virtual avatar route is the documented path for that.
inp = {"prompt": prompt, "image": uri(a.first), "duration": a.duration, "resolution": a.resolution, "aspect_ratio": "9:16",
       "fps": 24, "camera_fixed": True, "generate_audio": False, "watermark": False, "use_virtual_avatar": True}
if a.last:
    inp["last_frame_image"] = uri(a.last)
env = {}
for line in open(f"{ROOT}/engine/.env"):
    if re.match(r"^[A-Z_]+=", line):
        k, v = line.split("=", 1); env[k] = v.strip()
req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{env['CLOUDFLARE_ACCOUNT_ID']}/ai/run",
                             data=json.dumps({"model": MODEL, "input": inp}).encode(),
                             headers={"authorization": f"Bearer {env['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
t0 = time.time()
try:
    body = json.load(urllib.request.urlopen(req, timeout=900))
except urllib.error.HTTPError as err:
    sys.exit(f"FAILED HTTP {err.code}: {err.read().decode()[:700]}")
url = next(urls(body.get("result", body)), None)
if body.get("success") is False or not url:
    sys.exit(f"FAILED: {json.dumps(body)[:700]}")
data = urllib.request.urlopen(url, timeout=300).read()
file = f"{DIR}/remake-{a.tag}.mp4"
open(file, "wb").write(data)
entry = {"file": os.path.basename(file), "kind": "remake clip", "first_frame": os.path.basename(a.first),
         "last_frame": os.path.basename(a.last) if a.last else None, "duration_s": a.duration, "resolution": a.resolution,
         "provider": "cloudflare-workers-ai", "model": MODEL, "prompt": prompt, "estimate_usd": round(est, 2),
         "prompt_sha256": hashlib.sha256(prompt.encode()).hexdigest(), "output_sha256": hashlib.sha256(data).hexdigest(),
         "seconds": round(time.time() - t0), "is_ai": True, "human_review": "pending"}
mf = f"{DIR}/swap.manifest.json"
prev = json.load(open(mf))["outputs"] if os.path.exists(mf) else []
json.dump({"outputs": [x for x in prev if x["file"] != entry["file"]] + [entry]}, open(mf, "w"), indent=2)
print(file, entry["seconds"], "s")
