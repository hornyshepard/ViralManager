"""Paid (~0.15 USD): nano-banana-pro on Cloudflare puts a NEW invented person into the first frame, same pose."""
import base64, io, json, re, sys, urllib.request, hashlib
from PIL import Image
ROOT = "/Users/dumitrubabara/Downloads/ViralManager"
frame, out = sys.argv[1], sys.argv[2]
PROMPT = open(sys.argv[3]).read().strip()
env = {}
for line in open(f"{ROOT}/engine/.env"):
    if re.match(r"^[A-Z_]+=", line):
        k, v = line.split("=", 1); env[k] = v.strip().strip('"')
img = Image.open(frame).convert("RGB"); buf = io.BytesIO(); img.save(buf, "JPEG", quality=92)
inp = {"prompt": PROMPT, "aspect_ratio": "9:16", "image_size": "2K", "output_format": "jpg",
       "image_input": ["data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()]}
req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{env['CLOUDFLARE_ACCOUNT_ID']}/ai/run",
    data=json.dumps({"model": "google/nano-banana-pro", "input": inp}).encode(),
    headers={"authorization": f"Bearer {env['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
try:
    body = json.load(urllib.request.urlopen(req, timeout=600))
except urllib.error.HTTPError as e:
    sys.exit(f"FAILED HTTP {e.code}: {e.read().decode()[:600]}")
def urls(o):
    if isinstance(o, str) and o.startswith("https://"): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from urls(v)
    elif isinstance(o, list):
        for v in o: yield from urls(v)
u = next(urls(body.get("result", body)), None)
if not u: sys.exit("FAILED: " + json.dumps(body)[:600])
data = urllib.request.urlopen(u, timeout=300).read(); open(out, "wb").write(data)
print("saved", out, len(data), "bytes, sha256", hashlib.sha256(data).hexdigest()[:12])
