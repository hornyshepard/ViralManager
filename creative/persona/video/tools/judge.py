#!/usr/bin/env python3
"""Best-of-N picker for key frames (idea and rubric from ViMax agents/best_image_selector.py, MIT, read as text on 11 Oct 2026; our own code).
A vision model compares candidates on: character consistency with the sheet (must_keep / never), spatial consistency with the source frame (place and size),
description accuracy against the plan, and a clean picture (no borders, no text, no invented objects). Costs about 0.02-0.05 USD of Claude per call.
  judge.py --source FRAME.jpg --sheet DIR --plan plan.json --candidates a.jpg b.jpg [c.jpg ...] [--out judge.json]"""
import argparse, base64, io, json, os, re, sys, urllib.request
from PIL import Image
ROOT = "/Users/dumitrubabara/Downloads/ViralManager"
p = argparse.ArgumentParser(); p.add_argument("--source", required=True); p.add_argument("--sheet", required=True); p.add_argument("--plan", required=True)
p.add_argument("--candidates", nargs="+", required=True); p.add_argument("--out"); p.add_argument("--model"); a = p.parse_args()
c = json.load(open(os.path.join(a.sheet, "character.json"))); plan = json.load(open(a.plan))
env = {}
for line in open(f"{ROOT}/engine/.env"):
    if re.match(r"^[A-Z_]+=", line): k, v = line.split("=", 1); env[k] = v.strip()
def b64(path, side=1100):
    im = Image.open(path).convert("RGB"); im.thumbnail((side, side)); b = io.BytesIO(); im.save(b, "JPEG", quality=88); return base64.b64encode(b.getvalue()).decode()
img = lambda path: {"type": "image", "source": {"type": "media_type" and "base64", "media_type": "image/jpeg", "data": b64(path)}}
content = [{"type": "text", "text": "SOURCE FRAME (the real photograph; the person in it is replaced in the candidates; everything else must stay):"}, img(a.source),
           {"type": "text", "text": f"CHARACTER REFERENCE ({c['name']}, face picture from the approved sheet):"}, img(os.path.join(a.sheet, "face.jpg"))]
for i, path in enumerate(a.candidates): content += [{"type": "text", "text": f"CANDIDATE {i}:"}, img(path)]
rules = "\n".join(f"- must keep: {m}" for m in c.get("must_keep", [])) + "\n" + "\n".join(f"- never: {m}" for m in c.get("never", []))
content.append({"type": "text", "text": f"""You are a strict visual assessment expert. Compare the {len(a.candidates)} candidates (indexed from 0).
Criteria, each scored 0-10:
1. character: does the person match the reference face and the sheet rules below (gender, age, face shape, nose, hairstyle and hair colour, build, outfit)?
2. spatial: is he in the same place and the same size in the frame as the replaced person in the source frame, with the same crop (what the frame cuts)? Are left and right sides of the picture respected for arms and legs?
3. description: does the picture show what the description says?
4. clean: the rest of the picture is unchanged from the source frame (no new objects, no moved furniture, same light and exposure), no borders, no black bars, no text, no studio lighting on him.
Sheet rules:
{rules}
Description of the target: {plan['pose']}
Return ONLY a JSON object: {{"scores":[{{"index":0,"character":0,"spatial":0,"description":0,"clean":0,"notes":"one short sentence"}}],"best_index":0,"reason":"why the best one wins, and what is still wrong with it"}}. Choose one of the given indices; if none is good, choose the best and say what is wrong. Weight character and spatial most."""})
model = a.model or env.get("CLAUDE_MODEL", "claude-sonnet-5")
req = urllib.request.Request("https://api.anthropic.com/v1/messages", data=json.dumps({"model": model, "max_tokens": 1500, "messages": [{"role": "user", "content": content}]}).encode(),
                             headers={"x-api-key": env["ANTHROPIC_API_KEY"], "anthropic-version": "2023-06-01", "content-type": "application/json"})
try: body = json.load(urllib.request.urlopen(req, timeout=180))
except urllib.error.HTTPError as err: sys.exit("FAILED HTTP %s: %s" % (err.code, re.sub(r"sk-[A-Za-z0-9_-]+", "[key]", err.read().decode())[:500]))
text = "".join(b.get("text", "") for b in body["content"] if b.get("type") == "text")
res = json.loads(text[text.index("{"): text.rindex("}") + 1])
if not (isinstance(res.get("best_index"), int) and 0 <= res["best_index"] < len(a.candidates)): sys.exit("the judge returned an invalid index: " + text[:300])
res["best_file"] = a.candidates[res["best_index"]]; res["model"] = model
if a.out: json.dump(res, open(a.out, "w"), indent=2)
for s in res["scores"]: print(f"candidate {s['index']}: character {s['character']} spatial {s['spatial']} description {s['description']} clean {s['clean']} | {s['notes']}")
print("BEST:", res["best_file"], "|", res["reason"])
