#!/usr/bin/env python3
"""Paid step (about 0.15 USD per call): nano-banana-pro on Cloudflare replaces the person in ONE frame or photo with
one of our personas and is asked to keep everything else. Get a yes and show the estimate before running without --dry.
Without --dry Vetto is asked first whether the brand's cap allows it, and the cost is written into Vetto after the
call, success or failure (_gate.py). --brand SLUG, or VETTO_BRAND.

  swap_frame.py FRAME.jpg --tag v1 --scene "..." --pose "..." [--who "young woman"] [--light "..."]
                [--persona pink-buzzcut-man] [--outfit "..."] [--brand SLUG] [--dry]

Output: <frame stem>-swap-<tag>.jpg next to the frame, plus an entry in swap.manifest.json in the same folder.
--scene describes the place only (never the camera position: "seen from inside the fridge" made the model draw a
fridge door). --pose describes what the person does in this frame: place, size, arms, head, gaze, expression.
"""
import argparse, base64, hashlib, io, json, os, re, sys, time, urllib.request
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _gate  # Vetto's money gate: the brand's cap before the call, the cost after it

# The team's Vetto folder (characters, studio jobs, taste log, engine/.env): VETTO_HOME, else the main checkout on
# Dumitru's Mac, else the folder you run from. Never this skill's own folder: skills may be read from a clean copy.
_MAC = "/Users/dumitrubabara/Downloads/ViralManager"
ROOT = os.path.abspath(os.path.expanduser(os.environ.get("VETTO_HOME") or (_MAC if os.path.isdir(_MAC) else os.getcwd())))


def load_env():
    """Keys from the environment first, then from VETTO_ENV_FILE, ~/.vetto/config.env or $VETTO_HOME/engine/.env. Never printed."""
    vals = {}
    path = os.path.expanduser(os.environ.get("VETTO_ENV_FILE") or "~/.vetto/config.env")
    if not os.path.exists(path):
        path = f"{ROOT}/engine/.env"
    if os.path.exists(path):
        for line in open(path):
            if re.match(r"^[A-Z_]+=", line):
                k, v = line.split("=", 1)
                vals[k] = v.strip().strip('"')
    vals.update({k: v for k, v in os.environ.items() if k.startswith(("CLOUDFLARE_", "REPLICATE_")) or k == "PUBLIC_BASE_URL"})
    vals.setdefault("REPLICATE_API_KEY", vals.get("REPLICATE_API_TOKEN", ""))   # Replicate calls it a token
    return vals
PERSONA_DIR = f"{ROOT}/system/characters/frank-mey"  # the approved sheet (system/characters/frank-mey/character.json, sources)
MODEL = "google/nano-banana-pro"
USD = 0.15   # a call, at published rates
RATIOS = ["1:1", "3:2", "2:3", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"]

PERSONAS = {
    "pink-buzzcut-man": {
        # Approved realistic twin (character.json -> realistic_twin): face first, then the full outfit.
        "refs": ["face.jpg", "waist.jpg"],
        "look": "a real, ordinary European man of about 25 with a normal build; a very short buzzcut dyed a natural, slightly "
                "dusty pink, deeper magenta at the sides; a long prominent nose with a strong straight bridge; natural brown "
                "eyebrows; dark brown eyes; light natural stubble; fair skin",
        "outfit": "his plain pale-blue boxy cotton jacket with a stand-up collar, open over a plain white crew-neck T-shirt",
    },
}


def prompt(a, persona):
    outfit = a.outfit or persona["outfit"]
    if a.scene_ref:
        who_refs = ("the man shown in the SECOND image, which is a finished frame of this same scene with him already in it, "
                    "and in the THIRD image, a real photograph of his face")
        size = "His head is the same size in the frame as in the SECOND image."
        light = f"He is lit exactly as in the SECOND image, in this same room: {a.light}"
    else:
        who_refs = "the man shown in the SECOND and THIRD images, which are real photographs of the same man"
        size, light = "", f"He is lit exactly as the {a.who} was: {a.light}"
    return f"""Edit the FIRST image, a real {a.medium}: {a.scene} Replace ONLY the {a.who} with {who_refs}. Everything else stays pixel for pixel as it is in the first image: the room, the furniture, every object, the lights, the colours and the exposure. The camera does not move and does not zoom. Do not add anything at the edges and do not add any new object. Where the {a.who}'s body or hair covered the background, show the background behind it.

FRAMING AND POSE. He takes exactly the {a.who}'s place and size in the frame. {size} {a.pose}

THE MAN, exactly as in the second and third images: {persona['look']}. He wears {outfit}. No jewellery, no rings, no watch.

HANDS. Natural male hands with short, clean, unpainted nails. Do not copy the {a.who}'s nails, rings or bracelets.

LIGHT. The picture keeps exactly the light, colour and exposure of the original. {light}. The same camera noise and softness. He must not look brighter or sharper than the room, and it must not look like a studio photo.

AVOID: a brighter or lit-up person, studio lighting, a wider view, a smaller or bigger person, new objects, the plain backgrounds of the reference photos, painted or long nails, any change to the room, text, captions, watermark, frame."""


def env():
    return load_env()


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


p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("frame"); p.add_argument("--tag", required=True)
p.add_argument("--scene", required=True, help='the place, e.g. "a young woman stands in a dark kitchen at night."')
p.add_argument("--pose", required=True, help="what the person does in this frame, for him to copy")
p.add_argument("--who", default="person", help='who is replaced, e.g. "young woman"')
p.add_argument("--light", default="the same soft light from the same direction and the same shadows")
p.add_argument("--medium", default="frame from a phone video")
p.add_argument("--persona", default="pink-buzzcut-man", choices=sorted(PERSONAS))
p.add_argument("--outfit", help="override the persona's default outfit")
p.add_argument("--scene-ref", help="a finished swap frame from the same video, used as the 2nd reference so his light, size "
               "and look match it (a key frame for a remake); the persona's face photo stays as the 3rd")
p.add_argument("--dry", action="store_true", help="print the prompt and the estimate, no paid call")
_gate.add_brand(p)
a = p.parse_args()

persona = PERSONAS[a.persona]
text = prompt(a, persona)
ref_paths = ([os.path.abspath(a.scene_ref), f"{PERSONA_DIR}/{persona['refs'][0]}"] if a.scene_ref
             else [f"{PERSONA_DIR}/{r}" for r in persona["refs"]])
first = Image.open(a.frame)
ratio = min(RATIOS, key=lambda r: abs(eval(r.replace(":", "/")) - first.width / first.height))
small = first.copy(); small.thumbnail((1440, 2560))
print(f"frame {first.size}, aspect {ratio}, refs {[os.path.basename(r) for r in ref_paths]}, estimate about 0.15 USD\n\n{text}\n")
if a.dry:
    sys.exit()

e = env()
inp = {"prompt": text, "aspect_ratio": ratio, "image_size": "2K", "output_format": "jpg",
       "image_input": [uri(small)] + [uri(Image.open(r)) for r in ref_paths]}
req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{e['CLOUDFLARE_ACCOUNT_ID']}/ai/run",
                             data=json.dumps({"model": MODEL, "input": inp}).encode(),
                             headers={"authorization": f"Bearer {e['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"})
t0 = time.time()
data = _gate.run(a, ROOT, USD, f"{os.path.basename(a.frame)} frame {a.tag} ({MODEL})",
                 lambda: urllib.request.urlopen(_gate.cf_run(_gate.vetto_cost(ROOT), req, 600), timeout=300).read())
out_dir = os.path.dirname(os.path.abspath(a.frame))
stem = os.path.splitext(os.path.basename(a.frame))[0]
file = f"{out_dir}/{stem}-swap-{a.tag}.jpg"
open(file, "wb").write(data)
_gate.made(a, ROOT, file)   # the piece in Vetto: its file, generated
entry = {"file": os.path.basename(file), "frame_file": os.path.basename(a.frame), "persona": a.persona,
         "provider": "cloudflare-workers-ai", "model": MODEL, "aspect": ratio, "size": "2K",
         "refs": [os.path.basename(a.frame)] + [os.path.basename(r) for r in ref_paths], "prompt": text,
         "prompt_sha256": hashlib.sha256(text.encode()).hexdigest(), "output_sha256": hashlib.sha256(data).hexdigest(),
         "seconds": round(time.time() - t0), "is_ai": True, "human_review": "pending"}
mf = f"{out_dir}/swap.manifest.json"
prev = json.load(open(mf))["outputs"] if os.path.exists(mf) else []
json.dump({"outputs": [x for x in prev if x["file"] != entry["file"]] + [entry]}, open(mf, "w"), indent=2)
print(file, entry["seconds"], "s")
