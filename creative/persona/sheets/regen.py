#!/usr/bin/env python3
"""The five character-sheet prompts of the SYNTX 'Character Map' issue (document sent by Dumitru, 11 Oct 2026), adapted to a young man and filled from our approved sheets.
Paid (Nano Banana Pro on Cloudflare, about 0.24 USD per 4K image). Runs one prompt at a time, in order, and prints DONE <file> after each.
  char_sheets.py --sheet video/fred-may|video/frank-mey --out sheets/<id> [--only 1,2,3] [--size 4K] [--dry]
Prompts: 1 nine views (3x3) | 2 four views | 3 four views, extended (description, hair, outfit, shoes, face) | 4 three views, details and emotions (labelled) | 5 character board (dark dashboard)."""
import argparse, base64, hashlib, io, json, os, re, sys, time, urllib.request
from PIL import Image
ROOT = "/Users/dumitrubabara/Downloads/ViralManager"; MODEL = "google/nano-banana-pro"
p = argparse.ArgumentParser(); p.add_argument("--sheet", required=True); p.add_argument("--out", required=True); p.add_argument("--only"); p.add_argument("--size", default="4K"); p.add_argument("--cand", type=int, default=1); p.add_argument("--refs", default="face.jpg,full.jpg,waist.jpg"); p.add_argument("--tag", default="v2"); p.add_argument("--dry", action="store_true"); a = p.parse_args()
c = json.load(open(os.path.join(a.sheet, "character.json"))); N = c["name"]; ps2 = c["look"] == "ps2"
bare = lambda s: re.sub(r":\s+", ", ", re.sub(r"[.;,]+$", "", str(s or "").strip()))
low = lambda s: (s[0].lower() + s[1:]) if re.match(r"^(A|An|The)\s|^[A-Z][a-z]", s) else s
IDENT = " ".join(x for x in [f"{N} is {low(bare(c['who']))}.", f"{N} wears {low(bare(c['outfit']))}.", ps2 and c.get("style") and f"{N} keeps the look of the approved pictures: {low(bare(c['style']))}.",
        f"Keep on {N}: {'; '.join(bare(x) for x in c['must_keep'])}.", f"Avoid on {N}: {'; '.join(bare(x) for x in c['never'])}."] if x)
REFS = f"The reference images show {N}: keep his face, hair, build and outfit exactly as in them."
D = {  # facts per character, from the approved sheets (system/characters/<id>/character.json and creative/persona/character.json)
 "fred-may": dict(kind="painted early-2000s PlayStation 2 game-style", eyes="two soft dark smudges", build="slim", hair="a bright hot-pink buzzcut drawn as one tight polygon cap, deeper magenta at the back and sides, one colour family, never a different colour per facet",
   face="short pentagon-shaped face with a pointed chin, a long prominent nose with a strong bridge, soft blurred features, no stubble, warm light-beige skin", shoes="chunky white sneakers, each one a flat block, no laces",
   features="short pentagon face, pointed chin, long prominent nose, soft blurred features, warm light-beige skin, no stubble", outfit="pale-blue boxy jacket (one rigid block, two-triangle collar) open over a glowing white tee, baggy dark grey trousers, chunky white sneakers",
   palette="hair hot pink #F82880, hair shadow magenta #943177, skin #EABDA0, jacket #A2B8D7, tee #F3FDFE, trousers #3B3A44, sneakers #C7CADC",
   detail1="the jacket collar made of two triangles", detail2="a mitten hand: four fingers fused into one block and a separate thumb block",
   style="Painted, never photographed: " + bare(c["style"]) + ". Soft blurred face with the eyes as two dark smudges, hands as mitten blocks, flat painted shapes in every panel. No photorealism and no drawn outline."),
 "frank-mey": dict(kind="real, photographed", eyes="dark brown", build="slim", hair="a very short buzzcut dyed a natural dusty pink, deeper magenta at the sides, with a high straight hairline",
   face="narrow face, long prominent nose with a strong straight bridge, straight natural brown eyebrows, light natural stubble, a small mole on his left cheek beside the nose, fair skin", shoes="chunky white leather sneakers",
   features="narrow face, long prominent nose with a strong straight bridge, light natural stubble, small mole on the left cheek beside the nose, fair skin", outfit="short pale-blue cotton zip-up jacket with a small stand-up collar and no lapels, open over a plain white crew-neck tee, washed black baggy jeans, chunky white leather sneakers",
   palette="hair dusty pink about #A55C5B with deeper magenta sides, skin fair beige, jacket pale blue about #9BABC1, tee white, jeans washed black, sneakers white",
   detail1="the zip-up jacket collar and zip", detail2="his hand with short clean unpainted nails",
   style="Cinematic photorealism, character concept art presentation, sharp focus across all views, shallow depth of field on the background only. High-end editorial photography, ultra sharp details, elegant sophisticated cinematic tones. Pure photography: no stylization, no illustration.")}[c["id"]]
SHOT = "photorealistic" if not ps2 else D["kind"]

LOCKS = {
 "frank-mey": "CHARACTER LOCK (Frank Mey, identical in every picture): narrow face, face width to length about 1 to 1.4, straight jaw, narrow chin; a long nose with a strong straight bridge; dark brown eyes; straight natural brown eyebrows; light stubble, two days' growth, never a full beard, never clean-shaven; ONE small round dark-brown mole, 3 mm, on his left cheek (the right side of the picture when he faces us), level with the nostril and about 2 cm from the nose, and no other mole; a very short dusty-rose buzzcut, about #A55C5B, deeper magenta at the sides, high straight hairline, never neon, never brown, never purple; a pale-blue (#9BABC1) cotton zip-up jacket with a small stand-up collar, NO lapels, open over a plain white crew-neck tee; washed black baggy jeans; chunky white leather sneakers; short clean unpainted nails; NO ring, NO jewellery on any finger or wrist, NO watch, NO glasses, NO text or logos on him. He is about 25, slim, calm and ordinary, a real photographed person.",
 "fred-may": "CHARACTER LOCK (Fred May, identical in every picture): an early-2000s PlayStation 2 game character painted as a flat airbrushed picture, straight-line polygon shapes, soft airbrush gradients inside each shape, no drawn outlines; a short pentagon-shaped face with a pointed chin and a straight jaw; a long prominent nose with a strong bridge; the eyes are two soft dark smudges (no whites, no irises, no lashes), soft smoky brows, a soft closed mouth; no stubble; warm light-beige skin (#EABDA0) with warm brown shadows, never grey; the hair is ONE polygon cap, hot pink #F82880 shading to deeper magenta #943177 at the back and sides, never pastel; the pale-blue (#A2B8D7) jacket is ONE rigid block, its collar is TWO flat triangles, NO lapels, NO seams, NO pockets, NO folds, the sleeves are plain tubes with NO separate cuffs, open over a plain white crew-neck tee (#F3FDFE) that glows slightly; baggy dark grey (#3B3A44) trousers, one flat block per leg, NO folds; chunky white sneakers, each one block, no laces; the hands are mitten blocks: the four fingers fused into ONE block, the thumb a separate block, no fingernails; no jewellery, no text. NOT a cartoon, NOT an animation still, NOT a mascot, NOT Pixar, NOT a modern illustration."}
LOCK = LOCKS[c["id"]]
AVOID = "AVOID (never for this character): " + "; ".join(bare(x) for x in c["never"]) + "."
EMO = "Show each emotion only through the eyebrows, the mouth and a slight head tilt; the face stays himself." + (" The eyes stay two soft dark smudges." if ps2 else "")
P = {}
P[1] = ("1-nine-views", "1:1", f"""Professional cinematic {SHOT} character reference sheet of the same young man, {N}, multiple views in a single grid layout (9 panels 3x3: front portrait close-up, left profile portrait, right profile portrait, ¾ view (left), ¾ view (right), full body front, full body back view, high angle (top-down), low angle (looking up)), consistent character across all panels. Panel 8 is a HIGH ANGLE: the camera above him looking down at the top of his head. Panel 9 is a LOW ANGLE: the camera on the floor tilted steeply UP at him from below the chin, so we see the underside of his jaw, his chin and nostrils, the underside of the jacket collar and a plain grey ceiling; panels 8 and 9 must look clearly different. Neutral grey background, no text, no labels.

{REFS}
{LOCK}
{AVOID}

{D['style']}""")
P[2] = ("2-four-views", "16:9", f"""Show the same man. Character reference sheet - four views on a neutral grey background:
[VIEW 1 - FULL BODY, FRONT] Full-body front-facing three-quarter view of this character, full body visible head to feet.
[VIEW 2 - FULL BODY, REAR] Full-body rear view of the same character, directly from behind. Full body visible head to feet.
[VIEW 3 - FRONT CLOSE-UP] Head and shoulders close-up, straight-on front view. Sharp detail on the {'painted skin surface' if ps2 else 'skin texture'}, the hair and the jacket surface detail. Chest and shoulder clothing visible at the bottom of the frame.
[VIEW 4 - PROFILE CLOSE-UP] Head and shoulders close-up, 90-degree left profile view. Neck and upper shoulder visible.
Lighting & presentation: Clean studio lighting - soft key light upper left, gentle fill from the right. Consistent character identity, proportions and clothing details across all four views. No text, no watermarks, no extra figures, no background environment.

{REFS}
{LOCK}
{AVOID}

In the below style... {D['style']}""")
P[3] = ("3-four-views-extended", "16:9", f"""Show the same man. Character reference sheet - four views on a neutral grey background:
[VIEW 1 - FULL BODY, FRONT] Full-body front-facing three-quarter view of this character, full body visible head to feet.
[VIEW 2 - FULL BODY, REAR] Full-body rear view of the same character, directly from behind. Full body visible head to feet, showing the back of his head, the back of the jacket and the trousers.
[VIEW 3 - FRONT CLOSE-UP] Head and shoulders close-up, straight-on front view. Sharp detail on the face, the hair and the jacket collar. Chest and shoulders visible at the bottom of the frame.
[VIEW 4 - PROFILE CLOSE-UP] Head and shoulders close-up, 90-degree left profile view. Neck and upper shoulder visible.
CHARACTER DESCRIPTION: A young man in his mid-20s, 178 cm tall, {D['build']} build. {D['face']}. Eyes: {D['eyes']}. Calm, ordinary, slightly blank expression.
HAIR: {D['hair']}.
OUTFIT: {low(bare(c['outfit']))}.
ACCESSORIES: none, no jewellery, no chain, no watch, no glasses.
SHOES: {D['shoes']}.
SKIN AND FACE: {'no makeup, no stubble, no marks, soft blurred features' if ps2 else 'natural skin with light stubble and a small mole on the left cheek, no makeup, short clean unpainted nails'}.
LIGHTING & PRESENTATION: Clean studio lighting - soft key light from upper left, gentle fill from the right. Consistent character identity, proportions, hair and clothing details across all four views. No text, no watermarks, no extra figures, no background environment.

{REFS}
{LOCK}
{AVOID}

STYLE: {D['style']}""")
P[4] = ("4-views-details-emotions", "16:9", f"""Create a professional character reference sheet for {N}, young man, {D['build']}, 178 cm tall, eyes {D['eyes']}, very short pink buzzcut, wearing his outfit from the reference images.
Style: {'painted PS2 game-character look, flat even studio lighting, warm colour palette' if ps2 else 'ultrarealism, cinematic studio lighting, warm color palette'}, clean neutral off-white background.
LAYOUT - single horizontal character sheet, clearly organized:
TOP LEFT - label "CHARACTER: "{N}"" and "VIEWS"
- Three head views of the character in a row:
  - side profile (left)
  - front view (center, slightly larger, main hero shot)
  - back view (right)
TOP RIGHT - two "DETAIL" callouts with zoomed-in close-ups of key design elements: {D['detail1']}; {D['detail2']}.
BOTTOM ROW - "EXPRESSIONS" section:
Four small circular or framed portraits showing the same character with different emotions, each labeled underneath:
- Curious
- Concerned
- Joyful
- Stern
{EMO}
TYPOGRAPHY: clean minimal sans-serif labels in dark grey, small size, professional character-design-sheet style.
Maintain consistent character identity, proportions and outfit across all views and expressions. {'Painted PS2 game-character look in every panel: NOT a cartoon, NOT an illustration, NOT animation.' if ps2 else 'Photographic look in every panel.'} Soft even lighting, subtle shadows, no harsh contrast. 16:9 horizontal composition. Fill the whole sheet: the three head views across the top left two thirds, the two DETAIL callouts top right, and the four EXPRESSIONS portraits evenly spaced across the full width of the bottom row, nothing empty.

{REFS}
{LOCK}
{AVOID}""")
P[5] = ("5-character-board", "9:16", f"""Professional cinematic CHARACTER BOARD, dark UI dashboard layout, {'painted game-character compilation' if ps2 else 'photorealistic studio photography compilation'}, casting sheet aesthetic, production-ready reference document.
DESIGN SYSTEM:
- Background: deep matte black with subtle noise texture
- Accent color: orange for titles and panel headers
- Typography: bold condensed sans-serif (like "CHARACTER BOARD" title), clean uppercase labels, small white body text
- Thin orange corner brackets framing each panel
- Grid-based modular layout, generous spacing, minimalist HUD feel
- Vertical portrait orientation, 9:16 aspect ratio
HEADER SECTION (top):
- Large orange title "CHARACTER BOARD" (top-left)
- Big hero portrait of the character, front view, neutral expression, clean dark studio background, soft key light from left
- Info table on the right with these fields:
  - NAME: {N.upper()}
  - AGE: 25
  - HEIGHT: 178 cm
  - BUILD: {D['build']}
  - HAIR: very short pink buzzcut
  - EYES: {D['eyes']}
  - FEATURES: {D['features']}
  - OUTFIT: {D['outfit']}
  - CHARACTER: calm, ordinary, slightly blank.
PANEL 01 - VIEWS (5 pictures in a row): Same character, same outfit, same lighting, rotating around: FRONT -> 3/4 LEFT -> SIDE LEFT -> BACK -> 3/4 RIGHT. Full torso shots, consistent framing, dark studio background.
PANEL 02 - EXPRESSIONS (5 headshots in a row): Close-up head-and-shoulders portraits with different emotions: CALM -> LAUGHING -> INTENSE -> CONTEMPLATIVE -> CONFIDENT. Same lighting, same character identity, only the expression changes. {EMO}
PANEL 03 - DETAILS (3 close-up macros): FACE/EYES CLOSE-UP -> HAND CLOSE-UP -> OUTFIT DETAIL. Extreme close-ups showing texture: {'painted skin' if ps2 else 'skin'}, fabric. In the HAND CLOSE-UP the hand is bare: no ring, no bracelet, no jewellery of any kind.
PANEL 04 - OUTFIT FLAT-LAYS (exactly 4 items, one of each, on a black surface): OUTERWEAR (the jacket) -> TOP (the tee) -> BOTTOM (ONE pair of trousers) -> FOOTWEAR (ONE pair of sneakers). No shorts, no extra items. Product-photography style, top-down or standing display, neatly arranged like an e-commerce catalog.
PANEL 05 - LIGHTING / MOOD (4 portraits with different lighting): SOFT WINDOW LIGHT -> GOLDEN HOUR -> COOL BLUE NIGHT -> DRAMATIC RIM-LIGHT. Same face, dramatic mood shifts through lighting only.
PANEL 06 - COLOR PALETTE (5-6 color swatches with HEX codes): Extract dominant colors from the character and the wardrobe: {D['palette']}. Format: exactly six rectangular swatches, each with its colour name and its hex code printed underneath (hair, hair shadow, skin, jacket, trousers, sneakers).
CRITICAL RULES:
- IDENTICAL character face across all panels (same person)
- Consistent skin tone, hair and features in every picture
- {'Painted PS2 game-character look in every picture: no photography' if ps2 else 'Photorealistic quality, shot on Sony A7 IV / 85mm lens look'}
- Professional studio lighting, high dynamic range
- {'No photorealism, no drawn outline' if ps2 else 'No stylization, no illustration - pure photography'}
- All text in clean uppercase English, small size, high legibility
- Precise alignment, editorial magazine polish

{REFS}
{LOCK}
{AVOID}""")
only = [int(x) for x in a.only.split(",")] if a.only else sorted(P)
rate = 0.24 if a.size == "4K" else 0.14
print(f"{N} ({c['look']}): prompts {only} x {a.cand} candidates, {a.size}, estimate {len(only) * a.cand * rate:.2f} USD")
if a.dry:
    for k in only: print(f"\n=== {k} {P[k][0]} ({P[k][1]}, {len(P[k][2])} characters)\n{P[k][2][:900]}...")
    sys.exit()
def uri(path, side=1200):
    im = Image.open(path).convert("RGB"); im.thumbnail((side, side)); b = io.BytesIO(); im.save(b, "JPEG", quality=92); return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()
env = {}
for line in open(f"{ROOT}/engine/.env"):
    if re.match(r"^[A-Z_]+=", line): k, v = line.split("=", 1); env[k] = v.strip()
REFN = a.refs.split(","); refs = [uri(os.path.join(a.sheet, f)) for f in REFN]
def urls(o):
    if isinstance(o, str):
        if o.startswith("https://"): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from urls(v)
    elif isinstance(o, list):
        for v in o: yield from urls(v)
os.makedirs(a.out, exist_ok=True); mf = os.path.join(a.out, "manifest-calls.json"); calls = json.load(open(mf)) if os.path.exists(mf) else []
for k, ci in [(k, ci) for k in only for ci in range(1, a.cand + 1)]:
    name, ratio, text = P[k]; name = f"{name}-{a.tag}-c{ci}"; t0 = time.time()
    req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{env['CLOUDFLARE_ACCOUNT_ID']}/ai/run", headers={"authorization": f"Bearer {env['CLOUDFLARE_API_TOKEN']}", "content-type": "application/json"},
        data=json.dumps({"model": MODEL, "input": {"prompt": text, "aspect_ratio": ratio, "image_size": a.size, "output_format": "jpg", "image_input": refs}}).encode())
    try: body = json.load(urllib.request.urlopen(req, timeout=900))
    except urllib.error.HTTPError as err: print(f"FAILED {name}: HTTP {err.code} {re.sub(r'https?://[^ ]+', '[url]', err.read().decode())[:300]}", flush=True); continue
    except Exception as e: print(f"NO ANSWER {name}: {e} (outcome unknown, may be billed, not retried)", flush=True); continue
    url = next(urls(body.get("result", body)), None)
    if body.get("success") is False or not url: print(f"FAILED {name}: {json.dumps(body)[:300]}", flush=True); continue
    data = urllib.request.urlopen(url, timeout=300).read(); path = os.path.join(a.out, f"{name}.jpg"); open(path, "wb").write(data)
    calls.append({"file": os.path.basename(path), "prompt_no": k, "aspect": ratio, "size": a.size, "model": MODEL, "usd_estimate": rate, "prompt": text, "prompt_sha256": hashlib.sha256(text.encode()).hexdigest(),
                  "output_sha256": hashlib.sha256(data).hexdigest(), "seconds": round(time.time() - t0), "refs": REFN, "is_ai": True, "human_review": "pending"})
    json.dump(calls, open(mf, "w"), indent=2); print(f"DONE {path} {round(time.time() - t0)}s", flush=True)
