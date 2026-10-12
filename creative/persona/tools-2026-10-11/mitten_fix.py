"""mitten_fix.py in.jpg out.jpg "x,y x,y ..." ["x,y ..."] -> fuses spread fingers into one mitten block (free, local).
Each polygon covers the four fingers (not the thumb). Inside it, every pixel that is not solid skin (the gaps, their
soft edges, light slivers) takes the colour of the nearest solid skin, so the gaps close, the finger sides stay as
shallow grooves and the tips join into one bevelled line. The polygon edge is anti-aliased (drawn at 4x)."""
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter, binary_dilation

src, out, polys = sys.argv[1], sys.argv[2], sys.argv[3:]
img = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
H, W, _ = img.shape
corners = np.concatenate([img[:40, :40].reshape(-1, 3), img[:40, -40:].reshape(-1, 3)])
bgc = np.median(corners, axis=0)
is_bg = np.sqrt(((img - bgc) ** 2).sum(-1)) < 20
R, G, B = img[..., 0], img[..., 1], img[..., 2]
skin = (R > 140) & (R > G + 12) & (G > B) & (R - B > 40)
for ptxt in polys:
    pts = [tuple(map(float, p.split(","))) for p in ptxt.split()]
    big = Image.new("L", (W * 4, H * 4), 0)
    ImageDraw.Draw(big).polygon([(x * 4, y * 4) for x, y in pts], fill=255)
    alpha = np.asarray(big.resize((W, H), Image.BOX)).astype(np.float32) / 255  # soft polygon edge
    poly = alpha > 0
    near_bg = binary_dilation(is_bg, iterations=3)
    lum = 0.3 * R + 0.59 * G + 0.11 * B
    bright_sliver = lum > gaussian_filter(lum, 6) + 8  # thin light streaks left at the bottom of the gaps
    core = poly & skin & ~near_bg & ~bright_sliver
    fill = poly & ~core
    _, (iy, ix) = distance_transform_edt(~core, return_indices=True)  # nearest solid skin pixel
    filled = img.copy()
    filled[fill] = img[iy[fill], ix[fill]]
    inside = poly.astype(np.float32)
    num = np.stack([gaussian_filter(filled[..., c] * inside, 2.5) for c in range(3)], -1)
    soft = num / (gaussian_filter(inside, 2.5)[..., None] + 1e-6)
    new = np.where(fill[..., None], soft, filled)
    a = alpha[..., None]
    img = img * (1 - a) + new * a
    print("filled", int(fill.sum()), "px")
Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(out, quality=95, subsampling=0)
print("saved", out)
