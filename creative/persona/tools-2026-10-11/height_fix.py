"""Free local fix for the height sheets (11 Oct 2026). The model drew the figures taller than 178 cm next to the 203 cm
door and copied a stray hand into the empty left strip.
  height_fix.py raw.jpg clean.jpg ruler.jpg --leaf-top Y --ground Y --door-right X --strip X [--line-from X]
clean.jpg: strip cleared, each figure scaled about its feet so the top of the head is exactly 178 cm (door leaf = 203 cm).
ruler.jpg: the same plus a cm ruler in the strip and a dashed 178 cm line (for people; the clean one goes to the engine)."""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import label, find_objects, binary_dilation, gaussian_filter

a = sys.argv
raw, clean_out, ruler_out = a[1], a[2], a[3]
arg = lambda k: int(a[a.index(k) + 1])
LEAF_TOP, GROUND, DOOR_RIGHT, STRIP = arg("--leaf-top"), arg("--ground"), arg("--door-right"), arg("--strip")
DOOR_CM, TARGET_CM = 203.0, 178.0
pxcm = (GROUND - LEAF_TOP) / DOOR_CM

im = Image.open(raw).convert("RGB")
img = np.asarray(im).astype(np.float32)
H, W, _ = img.shape
bg = np.median(img[60:300, DOOR_RIGHT + 50:W - 50].reshape(-1, 3), axis=0)  # wall colour above the figures

# 1. clear the left strip (stray hand) down to the ground line
if "--ruler-only" not in a:
    img[:GROUND - 2, :STRIP] = bg

# 2. find the figures right of the door and scale each one about its feet
region = img[:GROUND - 3, DOOR_RIGHT + 30:]
fig = np.sqrt(((region - bg) ** 2).sum(-1)) > 26
fig = binary_dilation(fig, iterations=3)
lab, n = label(fig)
boxes = [(sl, (lab[sl] == i + 1).sum()) for i, sl in enumerate(find_objects(lab))]
boxes = [sl for sl, area in boxes if area > 20000]
report = []
out = img.copy()
if "--ruler-only" in a:  # the picture is already fixed (and finished): only measure and draw the ruler
    for sl in boxes:
        report.append(f"figure x{sl[1].start + DOOR_RIGHT + 30}: {(GROUND - sl[0].start) / pxcm:.1f} cm")
    boxes = []
for sl in boxes:
    y0, y1 = sl[0].start, GROUND - 3
    x0, x1 = sl[1].start + DOOR_RIGHT + 30, sl[1].stop + DOOR_RIGHT + 30
    h_cm = (GROUND - y0) / pxcm
    k = TARGET_CM / h_cm
    crop = img[y0:y1, x0:x1].copy()
    m = (np.sqrt(((crop - bg) ** 2).sum(-1)) > 14).astype(np.float32)
    m = gaussian_filter(binary_dilation(m > 0, iterations=2).astype(np.float32), 1.2)
    out[y0:y1, x0:x1] = bg  # remove the old figure (and its soft halo)
    nw, nh = max(1, round((x1 - x0) * k)), max(1, round((y1 - y0) * k))
    c2 = np.asarray(Image.fromarray(np.clip(crop, 0, 255).astype(np.uint8)).resize((nw, nh), Image.LANCZOS)).astype(np.float32)
    m2 = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).resize((nw, nh), Image.LANCZOS)).astype(np.float32)[..., None] / 255
    cx = (x0 + x1) // 2
    px0, py1 = cx - nw // 2, y1
    py0 = py1 - nh
    tgt = out[py0:py1, px0:px0 + nw]
    out[py0:py1, px0:px0 + nw] = tgt * (1 - m2) + c2 * m2
    report.append(f"figure x{x0}-{x1}: was {h_cm:.1f} cm, scaled x{k:.3f} -> {TARGET_CM:.0f} cm")
img = out
Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(clean_out, quality=94, subsampling=0)
print("\n".join(report), f"\npx per cm {pxcm:.2f}; saved", clean_out)

# 3. the ruler version (for people)
r = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
d = ImageDraw.Draw(r)
font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", int(pxcm * 4.2))
small = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", int(pxcm * 3.2))
ink = (60, 58, 64)
xr = int(STRIP * 0.62)
d.line([(xr, GROUND), (xr, GROUND - 210 * pxcm)], fill=ink, width=max(3, int(pxcm * 0.4)))
for cm in range(0, 211, 5):
    y = GROUND - cm * pxcm
    ln = pxcm * (6 if cm % 50 == 0 else 4 if cm % 10 == 0 else 2)
    d.line([(xr - ln, y), (xr, y)], fill=ink, width=max(2, int(pxcm * (0.35 if cm % 10 == 0 else 0.2))))
    if cm % 50 == 0:
        t = f"{cm}"
        tw = d.textlength(t, font=font)
        d.text((xr - ln - tw - pxcm * 2, y - pxcm * 2.6), t, fill=ink, font=font)
y178 = GROUND - TARGET_CM * pxcm
dash = int(pxcm * 4)
for x in range(xr, W - int(pxcm * 4), dash * 2):
    d.line([(x, y178), (x + dash, y178)], fill=(200, 40, 90), width=max(3, int(pxcm * 0.35)))
d.text((xr + pxcm * 2, y178 - pxcm * 6), "178 cm", fill=(200, 40, 90), font=font)
d.text((xr + pxcm * 2, LEAF_TOP - pxcm * 5), "ușa 203 cm", fill=ink, font=small)
r.save(ruler_out, quality=93, subsampling=0)
print("saved", ruler_out)
