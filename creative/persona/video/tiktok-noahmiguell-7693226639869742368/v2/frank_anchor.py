#!/usr/bin/env python3
"""Anchor picture for a Pruna 'animate' swap, composed the way the platform does it (engine/lib/character-swap.js framePrompt, PR #118
on origin/main, 11 Oct 2026) from the approved sheet of Frank Mey (system/characters/frank-mey, PR #116). Paid: about 0.14 USD (Nano Banana Pro).
  frank_anchor.py FRAME.jpg OUT.jpg [--dry]
Refs, as the platform picks them: the frame, then the approved face picture and the approved full-body picture (the sheet only when nothing else is approved)."""
import argparse, base64, hashlib, io, json, os, re, sys, time, urllib.request
from PIL import Image
ROOT = "/Users/dumitrubabara/Downloads/ViralManager"; HERE = os.path.dirname(os.path.abspath(__file__)); CH = os.path.join(HERE, "..", "frank-mey"); MODEL = "google/nano-banana-pro"
c = json.load(open(os.path.join(CH, "character.json")))
bare = lambda s: re.sub(r":\s+", ", ", re.sub(r"[.;,]+$", "", str(s or "").strip()))
lower_first = lambda s: (s[0].lower() + s[1:]) if re.match(r"^(A|An|The)\s|^[A-Z][a-z]", s) else s
def describe(c):
    n = c["name"]
    return " ".join(x for x in [f"{n} is {lower_first(bare(c['who']))}.", f"{n} wears {lower_first(bare(c['outfit']))}.",
        c.get("must_keep") and f"Keep on {n}: {'; '.join(bare(x) for x in c['must_keep'])}.", c.get("never") and f"Avoid on {n}: {'; '.join(bare(x) for x in c['never'])}."] if x)
# the plan Claude would write (lib/prompts/production.js writeSwap); written by hand here from the original's frames. No camera position in the scene.
PLAN = {"who_replaced": "young man",
  "scene": "A young man in a denim jacket and light jeans stands close to the camera on a dark street at night in Paris, in front of white vans and a tall stone apartment building with a few lit windows, a streetlight and tree leaves at the top, looking at the camera with his lips slightly parted as if mouthing a lyric.",
  "pose": "He is exactly as big in the frame as the young man: the top of his head is at about 27 percent of the frame height from the top, his head is about 12 percent of the frame height, his jacket spans about half of the frame width (from about 36 to 89 percent of the width), and the bottom edge of the frame cuts him at the upper thighs, so no knees, no shoes and no feet are visible. His hand on the LEFT side of the picture is pushed into his trouser pocket and his arm on the RIGHT side of the picture hangs down at his side, his shoulders are relaxed, his head is slightly forward, his mouth is slightly open as if mouthing a lyric, and his eyes look at the camera with a cool, slightly teasing look.",
  "light": "dim, warm night light from the streetlamp and the building, deep shadows, the picture dark and underexposed, his pale-blue jacket looks dull grey-blue and his white T-shirt looks dim grey-beige in this light, neither is bright or glowing, the same phone-camera noise", "framing": "thighs"}
who = PLAN["who_replaced"]; which = "SECOND and THIRD images"
text = f"""Edit the FIRST image, a real frame from a phone video: {PLAN['scene']} Replace ONLY the {who} with the man shown in the {which}, real photographs of the same man, our character {c['name']}. Everything else stays pixel for pixel as it is in the first image: the room, the furniture, every object, the lights, the colours and the exposure. The camera does not move and does not zoom. Do not add anything at the edges and do not add any new object. Where the {who}'s body or hair covered the background, show the background behind it.

FRAMING AND POSE. He takes exactly the {who}'s place and size in the frame. {PLAN['pose']} The camera is as far away as in the original.

THE MAN, exactly as in the second and third images: {describe(c)} No jewellery, no rings, no watch.

HANDS. Natural male hands with short, clean, unpainted nails. Do not copy the {who}'s nails, rings or bracelets.

LIGHT. The picture keeps exactly the light, colour and exposure of the original. He is lit exactly as the {who} was: {PLAN['light']}. The same camera noise and softness. He must not look brighter or sharper than the room, and it must not look like a studio photo.

AVOID: a brighter or lit-up person, studio lighting, a wider view, a smaller or bigger person, new objects, the plain backgrounds of the reference photos, painted or long nails, any change to the room, text, captions, watermark, frame."""
p = argparse.ArgumentParser(); p.add_argument("frame"); p.add_argument("out"); p.add_argument("--dry", action="store_true"); a = p.parse_args()
refs = ["face.jpg", "full.jpg"]
print(f"frame {Image.open(a.frame).size}, refs {[a.frame] + refs}, estimate about 0.14 USD\n\n{text}\n")
if a.dry: sys.exit()
def uri(path, side):
    i = Image.open(path).convert("RGB"); i.thumbnail((side, 2560)); b = io.BytesIO(); i.save(b, "JPEG", quality=92); return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()
env = {}
for line in open(f"{ROOT}/engine/.env"):
    if re.match(r"^[A-Z_]+=", line): k, v = line.split("=", 1); env[k] = v.strip()
inp = {"prompt": text, "aspect_ratio": "9:16", "image_size": "2K", "output_format": "jpg", "image_input": [uri(a.frame, 1440)] + [uri(os.path.join(CH, r), 1000) for r in refs]}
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
mf = os.path.join(HERE, "manifest-calls.json"); prev = json.load(open(mf)) if os.path.exists(mf) else []
prev.append({"step": "anchor", "file": os.path.basename(a.out), "model": MODEL, "usd_estimate": 0.14, "prompt_sha256": hashlib.sha256(text.encode()).hexdigest(), "prompt": text, "refs": [os.path.basename(a.frame)] + refs, "seconds": round(time.time() - t0), "output_sha256": hashlib.sha256(data).hexdigest()})
json.dump(prev, open(mf, "w"), indent=2); print(a.out, round(time.time() - t0), "s")
