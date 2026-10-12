# Character swap in a real video: Seedance 2.0 (Cloudflare) gets a cut of the original as reference_video and
# the approved realistic photos of the pink-buzzcut man as reference_images, and re-makes the clip with him
# instead of the person in it. Everything else (room, light, camera, timing, gestures) is asked to stay the same.
# Cloudflare takes reference_video only as a web URL, so the cut is served for the length of the call from the
# engine's public /static folder under a random name (engine PUBLIC_BASE_URL) and deleted right after.
# Usage: python3 swap-video.py START DURATION RESOLUTION TAG [--dry]
#   e.g. python3 swap-video.py 5 5 480p test1   (5 s from second 5, 480p: about 0.86 USD with video input)
import base64, hashlib, json, os, re, secrets, shutil, subprocess, sys, time, urllib.request

ROOT = "/Users/dumitrubabara/Downloads/ViralManager"
DIR = f"{ROOT}/creative/persona"
OUT = f"{DIR}/video"
SRC = "/Users/dumitrubabara/Downloads/IMG_8359.mov"
MODEL = "bytedance/seedance-2.0"
RATE = {"480p": 0.172, "720p": 0.372, "1080p": 0.914}  # USD per second with video input (Cloudflare model page, 8 Oct 2026)
REFS = ["pink-hair-man-real-v1a.jpg", "pink-hair-man-real-v1c.jpg", "pink-hair-man-real-v1b.jpg"]

PROMPT = """Edit the reference video: replace the young woman in the video with the young man shown in the reference images. Keep everything else in the video exactly the same: the same kitchen, the same dim evening light and colours, the same framing and the same handheld phone-camera movement, the same timing, and exactly the same body movements, gestures, head turns and facial expressions as the woman, frame by frame. Only the person changes; nothing is added and nothing is removed.

THE MAN, exactly as in the reference images: a real, ordinary European man of about 25 with a normal build; a very short buzzcut dyed a natural, slightly dusty pink, deeper magenta at the sides (no long hair); a long prominent nose with a strong straight bridge; natural brown eyebrows; dark brown eyes; light natural stubble; fair skin. He wears a plain pale-blue boxy cotton jacket with a stand-up collar, open over a plain white crew-neck T-shirt, and washed black baggy jeans. No jewellery.

A real, natural phone video, ultra-realistic, with the same dim light and colour as the original. No text, no captions, no subtitles, no music, no added objects, no effects, no cuts."""

def env():
    vals = {}
    for line in open(f"{ROOT}/engine/.env"):
        if re.match(r"^[A-Z_]+=", line):
            k, v = line.split("=", 1); vals[k] = v.strip()
    return vals

def b64(path, mime):
    return f"data:{mime};base64," + base64.b64encode(open(path, "rb").read()).decode()

def urls(o):
    if isinstance(o, str):
        if o.startswith("https://"): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from urls(v)
    elif isinstance(o, list):
        for v in o: yield from urls(v)

def main():
    start, dur, res, tag = float(sys.argv[1]), int(sys.argv[2]), sys.argv[3], sys.argv[4]
    os.makedirs(OUT, exist_ok=True)
    ref = f"{OUT}/ref-{tag}.mp4"
    # The phone file is rotated by metadata; ffmpeg applies it, so the cut is upright 720x1280 at 24 fps.
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(start), "-t", str(dur), "-i", SRC, "-vf", "scale=720:-2,fps=24",
                    "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-pix_fmt", "yuv420p", "-an", ref], check=True)
    inp = {"prompt": PROMPT, "reference_video": None, "reference_images": [b64(f"{DIR}/{r}", "image/jpeg") for r in REFS],
           "duration": dur, "resolution": res, "aspect_ratio": "9:16", "fps": 24, "camera_fixed": False,
           "generate_audio": False, "watermark": False, "use_virtual_avatar": True}
    print(f"ref {os.path.getsize(ref) / 1e6:.1f} MB, estimate {dur * RATE[res]:.2f} USD")
    if "--dry" in sys.argv: return
    e = env()
    hosted = f"{ROOT}/engine/public/tmp-swap-{secrets.token_hex(16)}.mp4"
    shutil.copyfile(ref, hosted)
    inp["reference_video"] = f"{e['PUBLIC_BASE_URL']}/static/{os.path.basename(hosted)}"
    try:
        call(e, inp, ref, start, dur, res, tag)
    finally:
        os.remove(hosted)

def call(e, inp, ref, start, dur, res, tag):
    req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{e['CLOUDFLARE_ACCOUNT_ID']}/ai/run",
                                 data=json.dumps({"model": MODEL, "input": inp}).encode(),
                                 headers={"authorization": f"Bearer {e['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
    t0 = time.time()
    try:
        body = json.load(urllib.request.urlopen(req, timeout=900))
    except urllib.error.HTTPError as err:
        sys.exit(f"FAILED HTTP {err.code}: {err.read().decode()[:600]}")
    if body.get("success") is False:
        sys.exit(f"FAILED: {json.dumps(body.get('errors'))[:600]}")
    url = next(urls(body.get("result", body)), None)
    if not url:
        sys.exit(f"FAILED: no video url in {json.dumps(body)[:400]}")
    data = urllib.request.urlopen(url, timeout=300).read()
    file = f"{OUT}/swap-{tag}.mp4"
    open(file, "wb").write(data)
    entry = {"file": os.path.basename(file), "source": os.path.basename(SRC), "start_s": start, "duration_s": dur, "resolution": res,
             "provider": "cloudflare-workers-ai", "model": MODEL, "refs": REFS, "prompt": PROMPT,
             "prompt_sha256": hashlib.sha256(PROMPT.encode()).hexdigest(), "output_sha256": hashlib.sha256(data).hexdigest(),
             "estimate_usd": round(dur * RATE[res], 2), "seconds": round(time.time() - t0), "is_ai": True, "human_review": "pending"}
    mf = f"{OUT}/swap.manifest.json"
    prev = json.load(open(mf))["outputs"] if os.path.exists(mf) else []
    json.dump({"outputs": [p for p in prev if p["file"] != entry["file"]] + [entry]}, open(mf, "w"), indent=2)
    print(file, entry["seconds"], "s")

main()
