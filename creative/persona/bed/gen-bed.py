# Frank Mey in bed, same pose/emotion/old-iPhone grain as the reference photo. Usage: python3 gen-bed.py TAG [--dry]
import base64, io, json, os, re, sys, time, urllib.request
from PIL import Image
ROOT = "/Users/dumitrubabara/Downloads/ViralManager"; DIR = f"{ROOT}/creative/persona"; OUT = f"{DIR}/bed"
MODEL = "google/nano-banana-pro"
CH = f"{ROOT}/system/characters/frank-mey"
REFS = [f"{OUT}/ref-emotion-2.jpg", f"{CH}/face.jpg", f"{CH}/waist.jpg"]
PROMPT = """The FIRST image is a real old low-quality phone snapshot: it gives the pose, the framing, the emotion, the light and the photo quality. The SECOND and THIRD images are real photographs of one man: keep his face, his long prominent nose with a strong straight bridge, his very short dusty-pink buzzcut, his light natural stubble, exactly ONE small mole on his left cheek beside the nose and no other moles or spots on his face, and his fair skin exactly as in those photographs. Make a new snapshot of THAT man instead of the person in the first image.

POSE AND EMOTION, 1:1 with the first image; copy the head and the eyes exactly. He sits in bed leaning back against the wall. One arm is raised and bent, the hand resting behind his ear against the side of his head; the other arm lies loosely along his body, the hand resting on the duvet. HEAD ANGLE: his face is turned only slightly (about 15 degrees) away from the camera toward the viewer's right, so it is still almost frontal, and the head is tilted a little (about 10 degrees) toward the raised hand, the chin slightly lowered. EYES: wide open, relaxed lids, looking into empty space past the camera, toward the viewer's right and slightly downward, with an unfocused blank stare: he is looking at nothing, spaced out, frozen, not thinking, not sad, not dreamy, not skeptical. EXPRESSION: completely deadpan; eyebrows relaxed and flat, only a little raised; mouth closed with the lips lightly together and slightly pursed; no smile, no frown, no tension. Real hands with five natural fingers and no painted nails.

FRAMING. From the top of his head to the waist (waist-up), square 1:1, the camera at his eye level a little to the side, him slightly off centre like in the first image, a part of the bed and a pillow at the edge. Behind him a plain warm beige-yellow bedroom wall and a bit of a dark corner, as in the first image. A rumpled duvet over his legs at the bottom of the frame.

CLOTHES. A plain white crew-neck cotton T-shirt, a little creased. No jacket, no jewellery, no logos.

PHOTO QUALITY, copied from the first image: it looks like an old photo taken in the evening with an iPhone 6 and weak indoor lamp light. Warm yellowish tungsten cast on everything, soft dim exposure, a flat on-camera feel, low resolution and soft detail, heavy visible grain and colour noise, mild JPEG compression artefacts, slightly blown and muddy highlights on the skin, lifted dark shadows, no sharpness, no studio look. It must look like a casual snapshot from an old phone camera, not a professional photo.

AVOID: a studio light, a beauty or model face, a sharp clean modern photo, cinematic light, painting, illustration, 3D, smooth skin, text, captions, logos, watermark, frame, borders."""
def env():
    v = {}
    for l in open(f"{ROOT}/engine/.env"):
        if re.match(r"^[A-Z_]+=", l): k, x = l.split("=", 1); v[k] = x.strip()
    return v
def uri(p):
    im = Image.open(p).convert("RGB"); im.thumbnail((1440, 1440)); b = io.BytesIO(); im.save(b, "JPEG", quality=92)
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()
def urls(o):
    if isinstance(o, str):
        if o.startswith("https://"): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from urls(v)
    elif isinstance(o, list):
        for v in o: yield from urls(v)
tag = sys.argv[1]
if "--dry" in sys.argv: print(PROMPT); sys.exit()
e = env()
inp = {"prompt": PROMPT, "aspect_ratio": "1:1", "image_size": "2K", "output_format": "jpg", "image_input": [uri(p) for p in REFS]}
req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{e['CLOUDFLARE_ACCOUNT_ID']}/ai/run",
    data=json.dumps({"model": MODEL, "input": inp}).encode(),
    headers={"authorization": f"Bearer {e['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
t0 = time.time()
try: body = json.load(urllib.request.urlopen(req, timeout=600))
except urllib.error.HTTPError as err: sys.exit(f"FAILED HTTP {err.code}: {err.read().decode()[:600]}")
url = next(urls(body.get("result", body)), None)
if body.get("success") is False or not url: sys.exit(f"FAILED: {json.dumps(body)[:600]}")
f = f"{OUT}/frank-bed-{tag}.jpg"; open(f, "wb").write(urllib.request.urlopen(url, timeout=300).read())
print("saved", f, round(time.time() - t0), "s")
