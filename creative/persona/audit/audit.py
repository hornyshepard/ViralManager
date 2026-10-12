#!/usr/bin/env python3
"""Audit one generated image (or video frame) against a character's approved sheet, rule by rule (a vision model checks every must_keep and every never of the sheet, the identity against the approved face and full-body pictures, and lists anything that is not part of the character).
Judge output is a set of hypotheses to check by eye, not a verdict. Costs about 0.05-0.08 USD of Claude per call.
  audit.py --sheet DIR --image PATH --label NAME --out audit/NAME.json [--tiles auto|none] [--context "text"]"""
import argparse, base64, io, json, os, re, sys, urllib.request
from PIL import Image
ROOT = "/Users/dumitrubabara/Downloads/ViralManager"
p = argparse.ArgumentParser(); p.add_argument("--sheet", required=True); p.add_argument("--image", required=True); p.add_argument("--label", required=True); p.add_argument("--out", required=True)
p.add_argument("--tiles", default="auto"); p.add_argument("--context", default=""); a = p.parse_args()
c = json.load(open(os.path.join(a.sheet, "character.json")))
env = {}
for line in open(f"{ROOT}/engine/.env"):
    if re.match(r"^[A-Z_]+=", line): k, v = line.split("=", 1); env[k] = v.strip()
def b64(im, side=1568):
    im = im.convert("RGB"); im.thumbnail((side, side)); b = io.BytesIO(); im.save(b, "JPEG", quality=90); return base64.b64encode(b.getvalue()).decode()
img = lambda im: {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": b64(im)}}
src = Image.open(a.image); W, H = src.size; tiles = []
if a.tiles == "auto":
    if W / H > 1.4: tiles = [("left half", src.crop((0, 0, W // 2, H))), ("right half", src.crop((W // 2, 0, W, H)))]
    elif H / W > 1.4: tiles = [(f"{n} third", src.crop((0, i * H // 3, W, (i + 1) * H // 3))) for i, n in enumerate(["top", "middle", "bottom"])]
    elif W > 2500: tiles = [("top half", src.crop((0, 0, W, H // 2))), ("bottom half", src.crop((0, H // 2, W, H)))]
content = [{"type": "text", "text": f"APPROVED REFERENCE PICTURES of {c['name']} (face, then full body):"}, img(Image.open(os.path.join(a.sheet, "face.jpg"))), img(Image.open(os.path.join(a.sheet, "full.jpg"))),
           {"type": "text", "text": f"IMAGE TO AUDIT ({a.label}), whole picture:"}, img(src)]
for name, t in tiles: content += [{"type": "text", "text": f"The same image, {name}, at higher detail:"}, img(t)]
mk = "\n".join(f"{i}. {m}" for i, m in enumerate(c["must_keep"], 1)); nv = "\n".join(f"{i}. {m}" for i, m in enumerate(c["never"], 1))
content.append({"type": "text", "text": f"""You are a strict consistency auditor for the AI character {c['name']} ({c['look']} look). Look at the image to audit and judge it against the approved sheet below. Be concrete and sceptical; if a rule cannot be judged from this image say NOT_VISIBLE; never guess.
{('Context: ' + a.context) if a.context else ''}
WHO HE IS: {c['who']}
OUTFIT: {c['outfit']}
{('STYLE: ' + c['style']) if c.get('style') else ''}
MUST KEEP:
{mk}
NEVER (off-limits for this character):
{nv}
Return ONLY a JSON object with these keys:
"identity": {{"score": 0-10, "same_person_as_reference": true/false, "notes": "what matches and what differs: face shape, nose, eyes, hair colour and cut, skin, age, build"}},
"must_keep": [{{"n": 1, "status": "PASS|FAIL|UNSURE|NOT_VISIBLE", "evidence": "short, where in the image"}}, ... one per rule above],
"never": [{{"n": 1, "status": "CLEAN|VIOLATION|UNSURE|NOT_VISIBLE", "evidence": "short, where in the image"}}, ... one per rule above],
"not_our_character": ["anything in the picture that is not part of this character and not asked for: other people, logos, text on his body or clothes, accessories, jewellery, props, a different outfit, marks on the face or skin"],
"panels": ["if the image has several panels or views: one short note per panel that is wrong or drifts; otherwise an empty list"],
"overall": {{"score": 0-10, "verdict": "one sentence", "top_fixes": ["the 3 most important things to fix in the next generation, as instructions for the prompt"]}}"""})
body = {"model": env.get("CLAUDE_MODEL", "claude-sonnet-5"), "max_tokens": 4000, "messages": [{"role": "user", "content": content}]}
req = urllib.request.Request("https://api.anthropic.com/v1/messages", data=json.dumps(body).encode(), headers={"x-api-key": env["ANTHROPIC_API_KEY"], "anthropic-version": "2023-06-01", "content-type": "application/json"})
try: resp = json.load(urllib.request.urlopen(req, timeout=240))
except urllib.error.HTTPError as err: sys.exit("FAILED HTTP %s: %s" % (err.code, re.sub(r"sk-[A-Za-z0-9_-]+", "[key]", err.read().decode())[:400]))
text = "".join(b.get("text", "") for b in resp["content"] if b.get("type") == "text")
def parse(t):
    return json.loads(t[t.index("{"): t.rindex("}") + 1])
try: res = parse(text)
except Exception:                                   # repair: ask for the same content as strictly valid JSON (text only, cheap)
    rb = {"model": body["model"], "max_tokens": 4000, "messages": [{"role": "user", "content": "Rewrite the following as strictly valid JSON (escape inner quotes, no trailing commas, no comments). Return ONLY the JSON object, same content, nothing else:\n" + text}]}
    rq = urllib.request.Request("https://api.anthropic.com/v1/messages", data=json.dumps(rb).encode(), headers={"x-api-key": env["ANTHROPIC_API_KEY"], "anthropic-version": "2023-06-01", "content-type": "application/json"})
    text = "".join(b.get("text", "") for b in json.load(urllib.request.urlopen(rq, timeout=240))["content"] if b.get("type") == "text"); res = parse(text)
res.update({"label": a.label, "image": a.image, "character": c["name"], "tiles": [n for n, _ in tiles]})
json.dump(res, open(a.out, "w"), indent=2, ensure_ascii=False)
bad = [m for m in res.get("never", []) if m.get("status") == "VIOLATION"]; fails = [m for m in res.get("must_keep", []) if m.get("status") == "FAIL"]
print(f"{a.label}: identity {res['identity']['score']}/10, overall {res['overall']['score']}/10, must-keep fails {len(fails)}, never violations {len(bad)}, not-our-character {len(res.get('not_our_character', []))}")
