# v5 = v4b + a longer, more prominent nose (Armenian/Georgian-like), a face about 10% shorter,
#      a soft blurred face centre (lighter over the nose), a colour fringe and a FINE grain.
# Free and local (no generation). Coordinates are for the 1611x2000 preview; K maps them to the real 1856x2304 file.
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

DIR = "/Users/dumitrubabara/Downloads/ViralManager/creative/persona"
SRC, OUT = f"{DIR}/pink-hair-man-v4b.jpg", f"{DIR}/pink-hair-man-v5.jpg"
K = 1.15
img = np.asarray(Image.open(SRC).convert("RGB")).astype(np.float32)
H, W, _ = img.shape
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

def blob(x0, y0, x1, y1, w):
    """Soft line between two preview-scale points, width w, values 0..1."""
    m = np.zeros((H, W), np.float32)
    for t in np.linspace(0, 1, 60):
        px, py = (x0 + (x1 - x0) * t) * K, (y0 + (y1 - y0) * t) * K
        m = np.maximum(m, np.exp(-(((xx - px) ** 2 + (yy - py) ** 2) / (2 * (w * K) ** 2))))
    return m

# 1) Nose: longer (the tip drops, the bridge root stays), a bit broader, with a darker bridge side,
#    a shadow under the tip and a nostril wing.
cx, cy, R = 998 * K, 840 * K, 165 * K
fall = np.clip(1 - ((xx - cx) ** 2 + (yy - cy) ** 2) / R ** 2, 0, 1) ** 2
sy_eff = 0.30 * np.where(yy > cy, 1.0, 0.45)
src_x = cx + (xx - cx) * (1 - 0.15 * fall)
src_y = cy + (yy - cy) * (1 - sy_eff * fall)
img = np.stack([map_coordinates(img[..., c], [src_y, src_x], order=1, mode="nearest") for c in range(3)], axis=-1)
shade = (blob(985, 790, 946, 930, 9) * 0.30 + blob(955, 962, 1050, 950, 11) * 0.38 + blob(1058, 905, 1066, 945, 8) * 0.20)[..., None]
img = img * (1 - shade) + img * np.array([0.62, 0.50, 0.46]) * shade

# 2) Shorter face: the head drops 89 px (preview scale) into the frame; the forehead loses 62 px, nose-to-chin 27 px,
#    so eyes, nose and mouth stay almost undistorted. The new strip at the top is the flat background.
S = np.array([0, 188, 400, 650, 950, 1285, 2000]) * K
O = np.array([89, 277, 489, 677, 977, 1285, 2000]) * K
rows = np.interp(np.arange(H, dtype=np.float32), O, S)
y0 = np.clip(np.floor(rows).astype(int), 0, H - 1)
y1 = np.clip(y0 + 1, 0, H - 1)
fr = (rows - y0)[:, None, None]
img = img[y0] * (1 - fr) + img[y1] * fr

# 3) Soft airbrush blur on the face centre (eyes, brows, mouth), only a third of it over the nose so its shape stays readable.
cx, cy, rx, ry = 940 * K, 930 * K, 235 * K, 300 * K
d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
mask = gaussian_filter(np.clip((1.15 - d) / 0.45, 0, 1), 25)
nose_keep = np.exp(-(((xx - 1000 * K) ** 2) / (2 * (75 * K) ** 2) + ((yy - 905 * K) ** 2) / (2 * (105 * K) ** 2)))
mask = (mask * (1 - 0.70 * nose_keep))[..., None]
soft = np.stack([gaussian_filter(img[..., c], 10) for c in range(3)], axis=-1)
out = img * (1 - mask) + soft * mask
light = np.stack([gaussian_filter(out[..., c], 1.6) for c in range(3)], axis=-1)
out = out * 0.55 + light * 0.45

# 4) Colour fringe and a FINE grain (smaller and weaker than v4c).
out[..., 0] = np.roll(out[..., 0], 3, axis=1)
out[..., 2] = np.roll(out[..., 2], -3, axis=1)
noise = gaussian_filter(np.random.default_rng(8).normal(0, 1, (H, W)).astype(np.float32), 0.45)
out = out + (noise / noise.std() * 7.5)[..., None]

Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(OUT, quality=93)
print("ok")
