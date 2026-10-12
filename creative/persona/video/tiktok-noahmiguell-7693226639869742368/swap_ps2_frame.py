#!/usr/bin/env python3
"""Paid step (about 0.15 USD): put the PS2-painted persona into a real photo frame, the rest of the photo stays as it is.
  swap_ps2_frame.py FRAME.jpg OUT.jpg --scene "..." --pose "..." --light "..." [--dry]
Refs: the frame, the PS2 portrait (face and style), the PS2 full-body front view (outfit). Cloudflare google/nano-banana-pro."""
import argparse, base64, hashlib, io, json, os, re, sys, time, urllib.request
from PIL import Image
ROOT = "/Users/dumitrubabara/Downloads/ViralManager"; HERE = os.path.dirname(os.path.abspath(__file__)); MODEL = "google/nano-banana-pro"
p = argparse.ArgumentParser(); p.add_argument("frame"); p.add_argument("out")
p.add_argument("--scene", required=True); p.add_argument("--pose", required=True); p.add_argument("--light", required=True); p.add_argument("--dry", action="store_true")
a = p.parse_args()
text = f"""Edit the FIRST image, a real photograph (a frame from a phone video): {a.scene} Replace ONLY the young man with the painted video-game character shown in the SECOND and THIRD images. Everything else stays a real photograph, pixel for pixel as in the first image: the street, the vans, the buildings, the trees, the lights, the colours and the exposure. The camera does not move and does not zoom. Do not add anything and do not paint the background.

FRAMING AND POSE. The character takes exactly the young man's place and size in the frame. {a.pose}

THE CHARACTER, exactly as in the second and third images: a young man of about 25 drawn as an early-2000s PlayStation 2 era game character painted like a flat airbrushed picture on canvas: a bright hot-pink buzzcut as one tight polygon cap, a short pentagon-shaped face with a pointed chin and a long prominent nose, soft blurred out-of-focus features, the eyes two soft dark smudges. His outline is made of straight lines; his body is built from a few large flat pieces; his hands are blocks with the fingers glued together like a mitten. He wears a plain pale-blue boxy jacket with a stand-up collar of two triangles, open over a plain white tee, plain dark grey baggy trousers and chunky white sneakers. No folds, no visible pocket seams or stitching, no jewellery. Soft airbrush gradients inside every shape, a faint blue fringe along dark edges, a fine film grain.

LIGHT. {a.light} He must not look brighter or sharper than the street; he sits in this photograph like a game character placed into a real night street.

AVOID: turning the street into a painting, a brighter or lit-up character, studio lighting, a wider view, a smaller or bigger character, new objects, a realistic photographic face, a drawn dark outline, text, captions, watermark, frame."""
im = Image.open(a.frame); ratio = "9:16"
print(f"frame {im.size}, refs [{os.path.basename(a.frame)}, ps2-ref-portrait.jpg, ps2-ref-front.jpg], estimate about 0.15 USD\n\n{text}\n")
if a.dry: sys.exit()
def uri(path, maxside=1440):
    i = Image.open(path).convert("RGB"); i.thumbnail((maxside, 2560)); b = io.BytesIO(); i.save(b, "JPEG", quality=92); return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()
env = {}
for line in open(f"{ROOT}/engine/.env"):
    if re.match(r"^[A-Z_]+=", line): k, v = line.split("=", 1); env[k] = v.strip()
inp = {"prompt": text, "aspect_ratio": ratio, "image_size": "2K", "output_format": "jpg", "image_input": [uri(a.frame), uri(f"{HERE}/ps2-ref-portrait.jpg", 900), uri(f"{HERE}/ps2-ref-front.jpg", 900)]}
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
try: body = json.load(urllib.request.urlopen(req, timeout=600))
except urllib.error.HTTPError as err: sys.exit(f"FAILED HTTP {err.code}: {err.read().decode()[:600]}")
url = next(urls(body.get("result", body)), None)
if body.get("success") is False or not url: sys.exit(f"FAILED: {json.dumps(body)[:600]}")
data = urllib.request.urlopen(url, timeout=300).read(); open(a.out, "wb").write(data)
mf = os.path.join(HERE, "swap.manifest.json"); prev = json.load(open(mf))["outputs"] if os.path.exists(mf) else []
entry = {"file": os.path.basename(a.out), "kind": "frame swap, PS2 persona", "frame_file": os.path.basename(a.frame), "provider": "cloudflare-workers-ai", "model": MODEL, "aspect": ratio, "size": "2K",
         "refs": [os.path.basename(a.frame), "ps2-ref-portrait.jpg", "ps2-ref-front.jpg"], "prompt": text, "prompt_sha256": hashlib.sha256(text.encode()).hexdigest(),
         "output_sha256": hashlib.sha256(data).hexdigest(), "seconds": round(time.time() - t0), "is_ai": True, "human_review": "pending"}
json.dump({"outputs": [x for x in prev if x["file"] != entry["file"]] + [entry]}, open(mf, "w"), indent=2); print(a.out, entry["seconds"], "s")
