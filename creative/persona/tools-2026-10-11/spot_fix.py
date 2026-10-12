"""spot_fix.py in.jpg out.jpg x,y,r [x,y,r ...] -> removes small skin spots (a mole on the wrong cheek) by filling each disk
from its surroundings (diffusion) and putting back the skin texture of a nearby clean patch. Free, local."""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

src, out, spots = sys.argv[1], sys.argv[2], [tuple(map(int, s.split(","))) for s in sys.argv[3:]]
img = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
for x, y, r in spots:
    R = r * 4
    y0, y1, x0, x1 = y - R, y + R, x - R, x + R
    patch = img[y0:y1, x0:x1].copy()
    yy, xx = np.mgrid[y0:y1, x0:x1]
    hole = (xx - x) ** 2 + (yy - y) ** 2 <= r * r
    fill = patch.copy()
    fill[hole] = patch[~hole].mean(axis=0)
    for _ in range(400):  # diffusion: the hole takes the smooth colour of its edge
        sm = np.stack([gaussian_filter(fill[..., c], 1.5) for c in range(3)], -1)
        fill[hole] = sm[hole]
    # skin texture from a clean patch just beside the spot (same size), high-pass only
    donor = img[y0:y1, x0 + 2 * R:x1 + 2 * R]
    tex = donor - np.stack([gaussian_filter(donor[..., c], 3) for c in range(3)], -1)
    soft = gaussian_filter(hole.astype(np.float32), 1.5)[..., None]
    img[y0:y1, x0:x1] = patch * (1 - soft) + (fill + tex) * soft
Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(out, quality=94, subsampling=0)
print("saved", out, spots)
