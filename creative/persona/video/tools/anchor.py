#!/usr/bin/env python3
"""Anchor picture for a Pruna 'animate' swap, composed as the platform does (engine/lib/character-swap.js framePrompt, PR #118/#119 on origin/main)
from a character sheet (system/characters/<id>, PR #116). Paid: about 0.14 USD (Nano Banana Pro).
  anchor.py FRAME.jpg OUT.jpg --sheet DIR --plan plan.json [--dry]
plan.json: who_replaced, scene (no camera position), pose, light, framing ("full" adds 'whole body visible down to the sneakers'), aspect ("9:16"...).
Refs, as the platform picks them: the frame, then the approved face picture and the approved full-body picture."""
import argparse, base64, hashlib, io, json, os, re, sys, time, urllib.request
from PIL import Image
ROOT = "/Users/dumitrubabara/Downloads/ViralManager"; MODEL = "google/nano-banana-pro"
p = argparse.ArgumentParser(); p.add_argument("--lock", help="text file with a CHARACTER LOCK block used instead of the sheet description"); p.add_argument("frame"); p.add_argument("out"); p.add_argument("--sheet", required=True); p.add_argument("--plan", required=True); p.add_argument("--dry", action="store_true"); a = p.parse_args()
LOCK = open(a.lock).read().strip() if a.lock else None
c = json.load(open(os.path.join(a.sheet, "character.json"))); plan = json.load(open(a.plan))
bare = lambda s: re.sub(r":\s+", ", ", re.sub(r"[.;,]+$", "", str(s or "").strip()))
lower_first = lambda s: (s[0].lower() + s[1:]) if re.match(r"^(A|An|The)\s|^[A-Z][a-z]", s) else s
n = c["name"]
describe = " ".join(x for x in [f"{n} is {lower_first(bare(c['who']))}.", f"{n} wears {lower_first(bare(c['outfit']))}.",
    c.get("style") and c["look"] == "ps2" and f"{n} keeps the look of the approved pictures: {lower_first(bare(c['style']))}.",
    c.get("must_keep") and f"Keep on {n}: {'; '.join(bare(x) for x in c['must_keep'])}.", c.get("never") and f"Avoid on {n}: {'; '.join(bare(x) for x in c['never'])}."] if x)
who = re.sub(r"^(the|a|an)\s+", "", plan["who_replaced"], flags=re.I); which = "SECOND and THIRD images"
shown = (f"the man shown in the {which}, approved pictures of our character {n}" if c["look"] == "ps2" else f"the man shown in the {which}, real photographs of the same man, our character {n}")
sentence = lambda s: s if re.search(r"[.!?]$", s.strip()) else s.strip() + "."
tail = " He keeps that painted look inside the real photographed place, which stays a real photograph." if c["look"] == "ps2" else ""
text = f"""Edit the FIRST image, a real frame from a phone video: {sentence(plan['scene'])} Replace ONLY the {who} with {shown}. Everything else stays pixel for pixel as it is in the first image: the room, the furniture, every object, the lights, the colours and the exposure. The camera does not move and does not zoom. Do not add anything at the edges and do not add any new object. Where the {who}'s body or hair covered the background, show the background behind it.

FRAMING AND POSE. He takes exactly the {who}'s place and size in the frame. {sentence(plan['pose'])} The camera is as far away as in the original{', and his whole body is visible down to the sneakers' if plan.get('framing') == 'full' else ''}.

THE MAN, exactly as in the second and third images: {LOCK or describe} No jewellery, no rings, no watch.{tail}

HANDS. {"His hands are mitten blocks as in the approved pictures: the four fingers fused into one block, the thumb a separate block, no fingernails, no rings." if c['look'] == 'ps2' else "Natural male hands with short, clean, unpainted nails."} Do not copy the {who}'s nails, rings or bracelets.

LIGHT. The picture keeps exactly the light, colour and exposure of the original. He is lit exactly as the {who} was: {plan['light']}. The same camera noise and softness. He must not look brighter or sharper than the room, and it must not look like a studio photo.

AVOID: a brighter or lit-up person, studio lighting, a wider view, a smaller or bigger person, new objects, the plain backgrounds of the reference photos, painted or long nails, any change to the room, text, captions, watermark, frame."""
refs = ["face.jpg", "full.jpg"]
print(f"frame {Image.open(a.frame).size}, refs {[os.path.basename(a.frame)] + refs}, estimate about 0.14 USD\n\n{text}\n")
if a.dry: sys.exit()
def uri(path, side):
    i = Image.open(path).convert("RGB"); i.thumbnail((side, 2560)); b = io.BytesIO(); i.save(b, "JPEG", quality=92); return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()
env = {}
for line in open(f"{ROOT}/engine/.env"):
    if re.match(r"^[A-Z_]+=", line): k, v = line.split("=", 1); env[k] = v.strip()
inp = {"prompt": text, "aspect_ratio": plan.get("aspect", "9:16"), "image_size": "2K", "output_format": "jpg", "image_input": [uri(a.frame, 1440)] + [uri(os.path.join(a.sheet, r), 1000) for r in refs]}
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
prev.append({"step": "anchor", "character": n, "file": os.path.basename(a.out), "model": MODEL, "usd_estimate": 0.14, "prompt_sha256": hashlib.sha256(text.encode()).hexdigest(), "prompt": text, "refs": [os.path.basename(a.frame)] + refs, "seconds": round(time.time() - t0), "output_sha256": hashlib.sha256(data).hexdigest()})
json.dump(prev, open(mf, "w"), indent=2); print(a.out, round(time.time() - t0), "s")
