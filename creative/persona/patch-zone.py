# Free local fix on frame-5.7s-swap-v2-final.jpg: the model invented a wine bottle and an oil bottle on the counter
# in the spot her hair hid. At 11.0 s she stands a little to the right, so the real counter there is visible; this
# copies it back (exposure matched), left of his outline. The strip that no frame shows is filled with the plain
# wall or counter next to it instead of invented objects. Outlines were traced by hand on a 50 px grid (4K frame).
import subprocess
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

DIR = "/Users/dumitrubabara/Downloads/ViralManager/creative/persona/video"
SRC = "/Users/dumitrubabara/Downloads/IMG_8359.mov"
PLATE_T = 11.0
GRAIN = 1.2  # matches the high-pass noise of the 4K phone frame in the flat wall (std about 1.2)
final_p = f"{DIR}/frame-5.7s-swap-v2-final.jpg"
plate_p = f"{DIR}/frame-{PLATE_T}s-plate.jpg"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(PLATE_T), "-i", SRC, "-frames:v", "1", "-q:v", "1", plate_p], check=True)

final = np.asarray(Image.open(final_p).convert("RGB")).astype(np.float32)
orig = np.asarray(Image.open(f"{DIR}/frame-5.7s.jpg").convert("RGB")).astype(np.float32)
plate = np.asarray(Image.open(plate_p).convert("RGB")).astype(np.float32)
H, W, _ = final.shape

# Exposure of the 11.0 s frame matched to the 5.7 s frame on the kettle and the wall, visible in both.
ref = (slice(2200, 2580), slice(150, 290))
gain = orig[ref].reshape(-1, 3).mean(0) / plate[ref].reshape(-1, 3).mean(0)
plate = plate * gain

def edge(points, ys):
    py, px = zip(*points)
    return np.interp(ys, py, px)

ys = np.arange(H, dtype=np.float32)
his = edge([(2150, 700), (2265, 650), (2285, 600), (2300, 555), (2330, 510), (2360, 490), (2420, 470), (2470, 455),
            (2520, 440), (2570, 420), (2620, 405), (2650, 400), (2700, 395), (2750, 385), (2800, 380)], ys)
her = edge([(2150, 650), (2270, 650), (2280, 525), (2335, 525), (2340, 450), (2350, 415), (2400, 385), (2450, 375),
            (2500, 375), (2550, 380), (2600, 390), (2650, 405), (2700, 430), (2750, 455), (2800, 480)], ys) - 10

xx = np.arange(W, dtype=np.float32)[None, :]
zone = np.zeros((H, W), bool)
zone[2200:2800, 150:] = True
zone &= xx < (his[:, None] - 6)
# Clean pixels come from the plate. The strip between her edge and his edge (seen in no frame) gets, per row, the
# plain wall or counter colour just left of her edge, smoothed down the rows, plus grain: nothing is invented there.
rows = np.arange(H)
# The colour comes from a 40 px band just left of her edge (plain wall or counter there). Per row, the pixel at the
# 95th percentile of brightness is used: the black plug and its shadow fill most of the band on their rows.
band = np.stack([plate[rows, (her - 14 - k).clip(0, W - 1).astype(int)] for k in range(40)], 1)
lum = band.mean(-1)
pick = np.argsort(lum, 1)[:, int(0.95 * band.shape[1])]
band = band[rows, pick][:, None, :]
plain = gaussian_filter(band[:, 0], (3, 0))[:, None, :]
grain = gaussian_filter(np.random.default_rng(5).normal(0, 1, (H, W)).astype(np.float32), 0.8)
plain = plain + (grain / grain.std() * GRAIN)[..., None]
# A 12 px crossfade at her edge so the strip has no visible border.
w = np.clip((xx - (her[:, None] - 12)) / 12, 0, 1)[..., None]
filled = plate * (1 - w) + plain * w

alpha = gaussian_filter(zone.astype(np.float32), 3)[..., None]
out = final * (1 - alpha) + filled * alpha
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(final_p, quality=95)
print("ok gain", np.round(gain, 3))
