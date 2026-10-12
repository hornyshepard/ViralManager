#!/usr/bin/env python3
"""Free local step: the model copies the old person's manicure (pale, long, glossy nails). This turns the visible
nails into natural male nails: the colour of the finger skin, a touch lighter and pinker, half of the original
shading (full shading keeps the polished shine).

  fix_nails.py IMAGE.jpg --boxes "x0,y0,x1,y1;x0,y0,x1,y1;..."     (edits in place; one box per nail)

Find the boxes with frames.py grid. Check the result brightened (frames.py compare --brighten 1.8): no pink
specks on the clothes around the fingertips, no pale nail left.
"""
import argparse, colorsys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, binary_opening, binary_dilation

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("image"); p.add_argument("--boxes", required=True)
a = p.parse_args()

img = np.asarray(Image.open(a.image).convert("RGB")).astype(np.float32)
H, W, _ = img.shape
lum = img.mean(-1)
mx, mn = img.max(-1), img.min(-1)
sat = (mx - mn) / (mx + 1e-6)
mask = np.zeros((H, W), bool)
target = img.copy()
for b in a.boxes.split(";"):
    x0, y0, x1, y1 = (int(v) for v in b.split(","))
    m = 14  # margin to read the finger skin around the nail
    box = (slice(y0 - m, y1 + m), slice(x0 - m, x1 + m))
    # Only warm finger skin: the pale nail and grey or blue clothes fall below this saturation.
    skin = (sat[box] > 0.40) & (lum[box] > 35)
    if skin.sum() < 20:
        print(f"box {b}: too little finger skin around it, skipped"); continue
    skin_rgb = np.median(img[box][skin], 0)
    # Nail = clearly lighter and greyer than the finger, and warm (red above blue keeps clothes out).
    warm = img[y0:y1, x0:x1, 0] - img[y0:y1, x0:x1, 2] > 12
    nail = np.zeros((H, W), bool)
    nail[y0:y1, x0:x1] = (lum[y0:y1, x0:x1] > skin_rgb.mean() * 1.12) & (sat[y0:y1, x0:x1] < 0.30) & warm
    nail = binary_dilation(binary_opening(nail, iterations=1), iterations=2)
    if not nail.any():
        print(f"box {b}: no pale nail found"); continue
    mask |= nail
    h, l, s = colorsys.rgb_to_hls(*(skin_rgb / 255))
    nail_rgb = np.array(colorsys.hls_to_rgb((h - 0.012) % 1, min(l * 1.08, 0.9), s * 0.85)) * 255
    shade = (lum[box] / max(lum[y0:y1, x0:x1][nail[y0:y1, x0:x1]].mean(), 1))[..., None]
    target[box] = nail_rgb * np.clip(shade, 0.7, 1.3) ** 0.5
    print(f"box {b}: skin {np.round(skin_rgb)} -> nail {np.round(nail_rgb)}, {int(nail.sum())} px")

alpha = gaussian_filter(mask.astype(np.float32), 1.5)[..., None]
out = img * (1 - alpha) + target * alpha
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(a.image, quality=95)
print("ok")
