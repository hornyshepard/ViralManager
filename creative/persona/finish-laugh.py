# Finish for the laughing pictures: the same house look as v5 (soft blurred face centre, lighter over the nose,
# a faint colour fringe, FINE grain). Free and local. Coordinates are for the 1611x2000 preview; K maps them to the real file.
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

DIR = "/Users/dumitrubabara/Downloads/ViralManager/creative/persona"
K = 1.15
# name: (face centre x, y, radius x, y, nose x, y, nose radius, blur sigma)
JOBS = {"a": (900, 960, 270, 330, 985, 880, 70, 9), "b": (950, 400, 135, 195, 945, 410, 40, 5)}

for name, (fx, fy, rx, ry, nx, ny, nr, sig) in JOBS.items():
    img = np.asarray(Image.open(f"{DIR}/pink-hair-man-laugh-{name}-raw.jpg").convert("RGB")).astype(np.float32)
    H, W, _ = img.shape
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.sqrt(((xx - fx * K) / (rx * K)) ** 2 + ((yy - fy * K) / (ry * K)) ** 2)
    mask = gaussian_filter(np.clip((1.15 - d) / 0.45, 0, 1), rx * K * 0.1)
    nose = np.exp(-(((xx - nx * K) ** 2 + (yy - ny * K) ** 2) / (2 * (nr * K) ** 2)))
    mask = (mask * (1 - 0.7 * nose))[..., None]
    soft = np.stack([gaussian_filter(img[..., c], sig) for c in range(3)], axis=-1)
    out = img * (1 - mask) + soft * mask
    light = np.stack([gaussian_filter(out[..., c], 1.6) for c in range(3)], axis=-1)
    out = out * 0.6 + light * 0.4
    out[..., 0] = np.roll(out[..., 0], 2, axis=1)
    out[..., 2] = np.roll(out[..., 2], -2, axis=1)
    noise = gaussian_filter(np.random.default_rng(8).normal(0, 1, (H, W)).astype(np.float32), 0.45)
    out = out + (noise / noise.std() * 7.5)[..., None]
    Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(f"{DIR}/pink-hair-man-laugh-{name}.jpg", quality=93)
    print("ok", name)
