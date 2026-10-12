# Finish for the second pictures: the same look as v5 (soft blurred face centre, lighter over the nose, a faint colour fringe, FINE grain).
# Free and local. Coordinates are for the 1611x2000 preview; K maps them to the real 1856x2304 file.
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

DIR = "/Users/dumitrubabara/Downloads/ViralManager/creative/persona"
K = 1.15
# name: (face centre x, y, radius x, y, nose x, y, blur sigma)
JOBS = {"a": (850, 500, 120, 165, 880, 470, 5), "b": (860, 360, 125, 165, 890, 380, 5)}

for name, (fx, fy, rx, ry, nx, ny, sig) in JOBS.items():
    img = np.asarray(Image.open(f"{DIR}/pink-hair-man-pic2{name}-raw.jpg").convert("RGB")).astype(np.float32)
    H, W, _ = img.shape
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.sqrt(((xx - fx * K) / (rx * K)) ** 2 + ((yy - fy * K) / (ry * K)) ** 2)
    mask = gaussian_filter(np.clip((1.15 - d) / 0.45, 0, 1), 10)
    nose = np.exp(-(((xx - nx * K) ** 2) / (2 * (30 * K) ** 2) + ((yy - ny * K) ** 2) / (2 * (40 * K) ** 2)))
    mask = (mask * (1 - 0.70 * nose))[..., None]
    soft = np.stack([gaussian_filter(img[..., c], sig) for c in range(3)], axis=-1)
    out = img * (1 - mask) + soft * mask
    light = np.stack([gaussian_filter(out[..., c], 1.6) for c in range(3)], axis=-1)
    out = out * 0.65 + light * 0.35
    out[..., 0] = np.roll(out[..., 0], 2, axis=1)
    out[..., 2] = np.roll(out[..., 2], -2, axis=1)
    noise = gaussian_filter(np.random.default_rng(8).normal(0, 1, (H, W)).astype(np.float32), 0.45)
    out = out + (noise / noise.std() * 7.5)[..., None]
    Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(f"{DIR}/pink-hair-man-pic2{name}.jpg", quality=93)
    print("ok", name)
