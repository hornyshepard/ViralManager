# Paid step of the depth route: Seedance 2.0 on Cloudflare gets the depth-silhouette video (motion only, nobody in it)
# as reference_video and Frank Mey's approved pictures, and draws him dancing in the scene. 0.372 USD/s at 720p with a
# video input. The silhouette is served from the engine's public folder under a random name during the call, then
# deleted. Usage: python3 seedance_depth.py SILHOUETTE.mp4 OUT.mp4 --start 0 --duration 5 [--model bytedance/seedance-2.0] [--dry]
import argparse, base64, hashlib, io, json, os, re, secrets, subprocess, sys, tempfile, time, urllib.request
from PIL import Image

ROOT = "/Users/dumitrubabara/Downloads/ViralManager"
CHAR = "/private/tmp/claude-501/-Users-dumitrubabara-Downloads-ViralManager/71231b42-8be7-4349-bfc0-08c60d264b5f/scratchpad/frank"
SHEET = json.loads(subprocess.run(["git", "-C", ROOT, "show", "pr-116:system/characters/frank-mey/character.json"],
                                  capture_output=True, text=True, check=True).stdout)
RATE = {"bytedance/seedance-2.0": 0.372, "bytedance/seedance-2.0-mini": 0.182}

p = argparse.ArgumentParser()
p.add_argument("silhouette"); p.add_argument("out")
p.add_argument("--start", type=float, default=0); p.add_argument("--duration", type=int, default=5)
p.add_argument("--model", default="bytedance/seedance-2.0", choices=sorted(RATE))
p.add_argument("--first-frame", help="optional first frame (e.g. the last frame of the previous part)")
p.add_argument("--dry", action="store_true")
a = p.parse_args()

bare = lambda s: re.sub(r"[.\s]+$", "", s.strip())
n = SHEET["name"]
PROMPT = " ".join([
    "Character swap of the reference video. Recreate the reference video exactly: the same location (a wet parking lot in heavy rain "
    "next to a beige warehouse wall with red vertical stripes, green trees and an overcast sky), the same light, the same camera "
    "angle and handheld camera movement, the same timing.",
    f"The coloured depth silhouette in the reference video is only a guide for one person's body and movements: in its place, {n}, "
    "the man in the reference images, dances with exactly the same body movements, arm swings, knee lifts and steps, from the very "
    "first frame. The coloured silhouette, its colours and its dark outline disappear completely; nothing of them stays.",
    f"{n} is {bare(SHEET['who'])[0].lower() + bare(SHEET['who'])[1:]}.",
    f"He wears {bare(SHEET['outfit'])[0].lower() + bare(SHEET['outfit'])[1:]}.",
    "He laughs with a big open smile while he dances, and he is wet from the rain. A real phone video: natural motion and body "
    "physics, realistic hands with five fingers, real rain. No text, no captions, no music, no other people.",
])
if len(PROMPT) > 2000:
    sys.exit(f"prompt {len(PROMPT)} chars > 2000")
est = a.duration * RATE[a.model]
print(f"{a.model} {a.start}+{a.duration}s 720p, estimate {est:.2f} USD\n{PROMPT}\n")
if a.dry:
    sys.exit()

env = {}
for line in open(f"{ROOT}/engine/.env"):
    if re.match(r"^[A-Z_]+=", line):
        k, v = line.split("=", 1); env[k] = v.strip()
tmp = tempfile.mkdtemp()
clip = f"{tmp}/ref.mp4"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(a.start), "-t", str(a.duration), "-i", a.silhouette, "-c:v", "libx264",
                "-crf", "16", "-pix_fmt", "yuv420p", "-an", "-movflags", "+faststart", clip], check=True)
hosted = f"{ROOT}/engine/public/tmp-swap-{secrets.token_hex(16)}.mp4"
subprocess.run(["cp", clip, hosted], check=True)


def uri(path):
    im = Image.open(path).convert("RGB"); im.thumbnail((1536, 1536))
    buf = io.BytesIO(); im.save(buf, "JPEG", quality=92)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


refs = [f"{CHAR}/face.jpg", f"{CHAR}/full.jpg", f"{CHAR}/head.jpg"]
inp = {"prompt": PROMPT, "reference_video": f"{env['PUBLIC_BASE_URL'].rstrip('/')}/static/{os.path.basename(hosted)}",
       "reference_images": [uri(r) for r in refs], "duration": a.duration, "resolution": "720p", "aspect_ratio": "9:16",
       "fps": 24, "camera_fixed": False, "generate_audio": False, "watermark": False, "use_virtual_avatar": True}
if a.first_frame:
    inp["image"] = uri(a.first_frame)
req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{env['CLOUDFLARE_ACCOUNT_ID']}/ai/run",
                             data=json.dumps({"model": a.model, "input": inp}).encode(),
                             headers={"authorization": f"Bearer {env['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
t0 = time.time()
try:
    body = json.load(urllib.request.urlopen(req, timeout=1500))
except urllib.error.HTTPError as err:
    sys.exit(f"FAILED HTTP {err.code}: {err.read().decode()[:700]}")
finally:
    os.remove(hosted)


def urls(o):
    if isinstance(o, str):
        if o.startswith("https://"): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from urls(v)
    elif isinstance(o, list):
        for v in o: yield from urls(v)


url = next(urls(body.get("result", body)), None)
if body.get("success") is False or not url:
    sys.exit(f"FAILED: {json.dumps(body)[:700]}")
data = urllib.request.urlopen(url, timeout=300).read()
open(a.out, "wb").write(data)
mf = os.path.join(os.path.dirname(os.path.abspath(a.out)), "genjutsu.manifest.json")
prev = json.load(open(mf))["outputs"] if os.path.exists(mf) else []
entry = {"file": os.path.basename(a.out), "route": "depth silhouette (Genjustsu idea, silhouette only) + Seedance reference_video",
         "model": a.model, "span_s": [a.start, a.start + a.duration], "refs": [os.path.basename(r) for r in refs], "prompt": PROMPT,
         "estimate_usd": round(est, 2), "output_sha256": hashlib.sha256(data).hexdigest(), "seconds": round(time.time() - t0),
         "is_ai": True, "human_review": "pending"}
json.dump({"outputs": [x for x in prev if x["file"] != entry["file"]] + [entry]}, open(mf, "w"), indent=2)
print(a.out, entry["seconds"], "s")
