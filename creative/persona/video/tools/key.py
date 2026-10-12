#!/usr/bin/env python3
"""Paid key frame with NO source video: Nano Banana Pro (Cloudflare), refs = approved Frank pictures (+ optional extra refs). About 0.14 USD.
  key.py OUT.jpg --sheet DIR --prompt-file p.txt [--ref extra.jpg ...] [--first-ref-extra] [--aspect 9:16] [--dry]
The character text is composed from the sheet exactly as anchor.py does (who, outfit, must_keep, never)."""
import argparse, base64, hashlib, io, json, os, re, sys, time, urllib.request
from PIL import Image
ROOT = "/Users/dumitrubabara/Downloads/ViralManager"; MODEL = "google/nano-banana-pro"
p = argparse.ArgumentParser(); p.add_argument("out"); p.add_argument("--sheet", required=True); p.add_argument("--prompt-file", required=True)
p.add_argument("--ref", action="append", default=[]); p.add_argument("--no-character", action="store_true"); p.add_argument("--aspect", default="9:16"); p.add_argument("--dry", action="store_true"); a = p.parse_args()
c = json.load(open(os.path.join(a.sheet, "character.json")))
bare = lambda s: re.sub(r":\s+", ", ", re.sub(r"[.;,]+$", "", str(s or "").strip()))
low = lambda s: (s[0].lower() + s[1:]) if re.match(r"^(A|An|The)\s|^[A-Z][a-z]", s) else s
n = c["name"]
describe = " ".join([f"{n} is {low(bare(c['who']))}.", f"{n} wears {low(bare(c['outfit']))}.", f"Keep on {n}: {'; '.join(bare(x) for x in c['must_keep'])}.", f"Avoid on {n}: {'; '.join(bare(x) for x in c['never'])}."])
scene = open(a.prompt_file).read().strip()
refs = a.ref + ([] if a.no_character else [os.path.join(a.sheet, "face.jpg"), os.path.join(a.sheet, "full.jpg")])
pos = {os.path.basename(r): i + 1 for i, r in enumerate(refs)}
text = scene.replace("{CHAR}", describe)
print(f"refs {[os.path.basename(r) for r in refs]}, aspect {a.aspect}, estimate about 0.14 USD\n\n{text}\n")
if a.dry: sys.exit()
def uri(path, side):
    i = Image.open(path).convert("RGB"); i.thumbnail((side, 2560)); b = io.BytesIO(); i.save(b, "JPEG", quality=92); return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()
env = {}
for line in open(f"{ROOT}/engine/.env"):
    if re.match(r"^[A-Z_]+=", line): k, v = line.split("=", 1); env[k] = v.strip()
inp = {"prompt": text, "aspect_ratio": a.aspect, "image_size": "2K", "output_format": "jpg", "image_input": [uri(r, 1440) for r in refs]}
req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{env['CLOUDFLARE_ACCOUNT_ID']}/ai/run", data=json.dumps({"model": MODEL, "input": inp}).encode(), headers={"authorization": f"Bearer {env['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
def urls(o):
    if isinstance(o, str):
        if o.startswith("https://"): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from urls(v)
    elif isinstance(o, list):
        for v in o: yield from urls(v)
t0 = time.time()
try: body = json.load(urllib.request.urlopen(req, timeout=600))
except urllib.error.HTTPError as err: sys.exit("FAILED HTTP %s: %s" % (err.code, re.sub(r"https?://[^ ]+", "[url]", err.read().decode())[:500]))
url = next(urls(body.get("result", body)), None)
if body.get("success") is False or not url: sys.exit("FAILED: " + json.dumps(body)[:500])
data = urllib.request.urlopen(url, timeout=300).read(); open(a.out, "wb").write(data)
mf = os.path.join(os.path.dirname(os.path.abspath(a.out)), "manifest-calls.json"); prev = json.load(open(mf)) if os.path.exists(mf) else []
prev.append({"step": "key frame", "character": n, "file": os.path.basename(a.out), "model": MODEL, "usd_estimate": 0.14, "prompt_sha256": hashlib.sha256(text.encode()).hexdigest(), "prompt": text, "refs": [os.path.basename(r) for r in refs], "seconds": round(time.time() - t0), "output_sha256": hashlib.sha256(data).hexdigest(), "is_ai": True, "human_review": "pending"})
json.dump(prev, open(mf, "w"), indent=2); print(a.out, round(time.time() - t0), "s")
