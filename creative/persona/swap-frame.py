# Character swap on ONE frame of a real video (the Seedance video route refuses real people): the frame is cut
# at full size, then nano-banana-pro replaces the person with the approved realistic pink-buzzcut man and keeps
# the rest of the frame. Usage: python3 swap-frame.py SECONDS TAG [--dry]   e.g. python3 swap-frame.py 5.7 v1
import base64, hashlib, io, json, os, re, subprocess, sys, time, urllib.request
from PIL import Image

ROOT = "/Users/dumitrubabara/Downloads/ViralManager"
DIR = f"{ROOT}/creative/persona"
OUT = f"{DIR}/video"
SRC = "/Users/dumitrubabara/Downloads/IMG_8359.mov"
MODEL = "google/nano-banana-pro"
REFS = ["pink-hair-man-real-v1a.jpg", "pink-hair-man-real-v1c.jpg"]

PROMPT = """Edit the FIRST image, a real frame from a dark phone video: a young woman stands in a dark kitchen at night, arms crossed, looking straight at the camera with an unimpressed, slightly annoyed face. Replace ONLY the woman with the man shown in the SECOND and THIRD images, which are real photographs of the same man. Everything else stays pixel for pixel as it is in the first image: the kitchen, the cabinets, the counter and everything on it, the ceiling lights, the colours and the exposure. The camera does not move and does not zoom. Do not add anything at the edges: no fridge, no door, no shelves, no new objects. Where her long hair covered the kitchen, show the kitchen behind it.

FRAMING AND POSE. He takes exactly her place and her size in the frame: his head at the same height and the same size as hers, in the same place, his crossed arms at the bottom of the picture where her crossed arms are, cropped by the bottom edge at the same height as her (his jeans and belt are not visible). His arms are crossed across his chest the same way, his head is straight and he looks straight at the camera with the same unimpressed, slightly annoyed expression: lips pressed together, brows slightly lowered.

THE MAN, exactly as in the second and third images: a real, ordinary European man of about 25 with a normal build; a very short buzzcut dyed a natural, slightly dusty pink, deeper magenta at the sides; a long prominent nose with a strong straight bridge; natural brown eyebrows; dark brown eyes; light natural stubble; fair skin. He wears his plain pale-blue boxy cotton jacket with a stand-up collar, open over a plain white crew-neck T-shirt. No jewellery.

LIGHT. The picture stays dark and underexposed exactly like the original frame. He is lit exactly as dimly as she was: the same soft, weak, cool light on the face from the front, the same deep shadows; his face is as dark as her face and his jacket looks greyish blue in the dark. The same phone-camera noise and softness. He must not look brighter or sharper than the room, and it must not look like a studio photo.

AVOID: a brighter or lit-up person, studio lighting, a fridge door or shelves, a wider view, a smaller person, the yellow or green backgrounds of the reference photos, any change to the kitchen, text, captions, watermark, frame."""

def env():
    vals = {}
    for line in open(f"{ROOT}/engine/.env"):
        if re.match(r"^[A-Z_]+=", line):
            k, v = line.split("=", 1); vals[k] = v.strip()
    return vals

def uri(img):
    buf = io.BytesIO(); img.convert("RGB").save(buf, "JPEG", quality=92)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()

def urls(o):
    if isinstance(o, str):
        if o.startswith("https://"): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from urls(v)
    elif isinstance(o, list):
        for v in o: yield from urls(v)

t, tag = float(sys.argv[1]), sys.argv[2]
os.makedirs(OUT, exist_ok=True)
frame = f"{OUT}/frame-{t}s.jpg"
# The phone file is rotated by metadata; ffmpeg applies it, so the frame is upright 2160x3840.
subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-i", SRC, "-frames:v", "1", "-q:v", "1", frame], check=True)
first = Image.open(frame); first.thumbnail((1440, 2560))
images = [uri(first)] + [uri(Image.open(f"{DIR}/{r}")) for r in REFS]
print("frame", frame, Image.open(frame).size, "estimate about 0.15 USD")
if "--dry" in sys.argv: sys.exit()

e = env()
inp = {"prompt": PROMPT, "aspect_ratio": "9:16", "image_size": "2K", "output_format": "jpg", "image_input": images}
req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{e['CLOUDFLARE_ACCOUNT_ID']}/ai/run",
                             data=json.dumps({"model": MODEL, "input": inp}).encode(),
                             headers={"authorization": f"Bearer {e['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
t0 = time.time()
try:
    body = json.load(urllib.request.urlopen(req, timeout=600))
except urllib.error.HTTPError as err:
    sys.exit(f"FAILED HTTP {err.code}: {err.read().decode()[:600]}")
url = next(urls(body.get("result", body)), None)
if body.get("success") is False or not url:
    sys.exit(f"FAILED: {json.dumps(body)[:600]}")
data = urllib.request.urlopen(url, timeout=300).read()
file = f"{OUT}/frame-{t}s-swap-{tag}.jpg"
open(file, "wb").write(data)
entry = {"file": os.path.basename(file), "source": os.path.basename(SRC), "frame_s": t, "frame_file": os.path.basename(frame),
         "provider": "cloudflare-workers-ai", "model": MODEL, "aspect": "9:16", "size": "2K", "refs": [os.path.basename(frame)] + REFS,
         "prompt": PROMPT, "prompt_sha256": hashlib.sha256(PROMPT.encode()).hexdigest(), "output_sha256": hashlib.sha256(data).hexdigest(),
         "seconds": round(time.time() - t0), "is_ai": True, "human_review": "pending"}
mf = f"{OUT}/swap.manifest.json"
prev = json.load(open(mf))["outputs"] if os.path.exists(mf) else []
json.dump({"outputs": [p for p in prev if p["file"] != entry["file"]] + [entry]}, open(mf, "w"), indent=2)
print(file, entry["seconds"], "s")
