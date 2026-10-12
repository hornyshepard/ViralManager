import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

SRC = "/Users/dumitrubabara/Downloads/ViralManager/creative/persona/pink-hair-man-v4b.jpg"
OUT = "/Users/dumitrubabara/Downloads/ViralManager/creative/persona/pink-hair-man-v4c.jpg"
K = 1.15  # displayed -> original coordinates
img = np.asarray(Image.open(SRC).convert("RGB")).astype(np.float32)
H, W, _ = img.shape

# 1) Blur only the face centre (eyes, brows, nose, mouth) with a feathered elliptical mask.
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
cx, cy, rx, ry = 940 * K, 880 * K, 235 * K, 320 * K
d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
mask = np.clip((1.15 - d) / 0.45, 0, 1)            # 1 inside, feathered out
mask = gaussian_filter(mask, 25)[..., None]
soft = np.stack([gaussian_filter(img[..., c], 11) for c in range(3)], axis=-1)
out = img * (1 - mask) + soft * mask

# 2) A touch of softness everywhere (airbrush feel), keeping the hard silhouette.
light = np.stack([gaussian_filter(out[..., c], 1.6) for c in range(3)], axis=-1)
out = out * 0.55 + light * 0.45

# 3) Colour fringe: shift red and blue a little in opposite directions.
s = 3
out[..., 0] = np.roll(out[..., 0], s, axis=1)
out[..., 2] = np.roll(out[..., 2], -s, axis=1)

# 4) Heavy fine grain, monochrome, slightly soft.
rng = np.random.default_rng(8)
noise = gaussian_filter(rng.normal(0, 1, (H, W)).astype(np.float32), 0.8)
noise = noise / noise.std() * 15
out = out + noise[..., None]

Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(OUT, quality=93)
print("ok", W, H)
