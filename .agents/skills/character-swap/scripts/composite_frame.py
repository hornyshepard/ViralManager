#!/usr/bin/env python3
"""Free local step: keep the ORIGINAL frame everywhere except where the old or the new person is.

  composite_frame.py ORIGINAL.jpg GENERATED.jpg OUT.jpg [--band 0,0.36] [--keep-above 0.30]
                     [--thresh 10] [--dilate 45] [--feather 14] [--grain 3]

1. Registers the generated image on the original (scale + shift), measured on a horizontal band with NO person
   in either image (--band, fractions of the height; ceiling and upper cabinets worked on the kitchen frame).
2. Matches its exposure on that band.
3. Mask = where the two images really differ (old outline + new outline), cleaned, filled, widened by --dilate px
   (the shadow side of an arm is close to the wall in tone, so a narrow margin leaves a ghost of the old person),
   feathered by --feather px. Nothing changes above --keep-above (fraction of the height; 0 to allow everywhere).
4. Adds a little grain in the swapped area, since the model output is softer than a phone frame.
Writes OUT.jpg and OUT-mask.png. Check the edges at full size with frames.py compare --box ... --brighten 2.
"""
import argparse
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, binary_opening, binary_closing, binary_fill_holes, binary_dilation, label, zoom

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("original"); p.add_argument("generated"); p.add_argument("out")
p.add_argument("--band", default="0,0.36", help="person-free band used for registration, fractions y0,y1")
p.add_argument("--keep-above", type=float, default=0.30)
p.add_argument("--thresh", type=float, default=10); p.add_argument("--dilate", type=int, default=45)
p.add_argument("--feather", type=float, default=14); p.add_argument("--grain", type=float, default=3.0)
a = p.parse_args()

orig = np.asarray(Image.open(a.original).convert("RGB")).astype(np.float32)
gen_img = Image.open(a.generated).convert("RGB")
H, W, _ = orig.shape
b0, b1 = (int(float(v) * H) for v in a.band.split(","))


def placed(scale, dx, dy):
    g = np.asarray(gen_img.resize((round(gen_img.width * scale), round(gen_img.height * scale)), Image.LANCZOS)).astype(np.float32)
    canvas = np.zeros_like(orig); valid = np.zeros((H, W), bool)
    y0, x0 = max(dy, 0), max(dx, 0)
    y1, x1 = min(dy + g.shape[0], H), min(dx + g.shape[1], W)
    canvas[y0:y1, x0:x1] = g[y0 - dy:y1 - dy, x0 - dx:x1 - dx]; valid[y0:y1, x0:x1] = True
    return canvas, valid


# 1) Registration on a quarter-size copy: a coarse pass (scale between "fit width" and "fit height" +-2%,
#    shift +-48 px), then a fine pass around the best guess (scale steps 5x smaller, shift steps of 4 px).
small = 0.25
o_s = zoom(orig.mean(-1), small, order=1)
sb0, sb1 = int(b0 * small), int(b1 * small)
gray = gen_img.convert("L")


def corr(scale, dx, dy):
    """Correlation on the band; (dx, dy) is the shift from the centred position, in quarter-size pixels."""
    gw, gh = gen_img.width * scale, gen_img.height * scale
    ox, oy = round((W - gw) / 2 * small) + dx, round((H - gh) / 2 * small) + dy
    gs = np.asarray(gray.resize((round(gw * small), round(gh * small)), Image.BILINEAR)).astype(np.float32)
    canvas = np.zeros(o_s.shape, np.float32); valid = np.zeros(o_s.shape, bool)
    y0, x0 = max(oy, 0), max(ox, 0); y1, x1 = min(oy + gs.shape[0], canvas.shape[0]), min(ox + gs.shape[1], canvas.shape[1])
    canvas[y0:y1, x0:x1] = gs[y0 - oy:y1 - oy, x0 - ox:x1 - ox]; valid[y0:y1, x0:x1] = True
    c, v, o = canvas[sb0:sb1], valid[sb0:sb1], o_s[sb0:sb1]
    u, w = o[v] - o[v].mean(), c[v] - c[v].mean()
    return (u * w).sum() / np.sqrt((u * u).sum() * (w * w).sum() + 1e-6), round(ox / small), round(oy / small)


lo, hi = min(W / gen_img.width, H / gen_img.height) * 0.98, max(W / gen_img.width, H / gen_img.height) * 1.02
step = (hi - lo) / 16
best = max((corr(sc, dx, dy) + (sc, dx, dy) for sc in np.linspace(lo, hi, 17)
            for dx in range(-12, 13, 2) for dy in range(-12, 13, 2)), key=lambda r: r[0])
_, _, _, sc0, dx0, dy0 = best
best = max((corr(sc, dx, dy) + (sc, dx, dy) for sc in np.linspace(sc0 - step, sc0 + step, 11)
            for dx in range(dx0 - 2, dx0 + 3) for dy in range(dy0 - 2, dy0 + 3)), key=lambda r: r[0])
score, ox, oy, scale = best[0], best[1], best[2], best[3]
gen, valid = placed(scale, ox, oy)
print(f"registration: scale {scale:.4f}, offset ({ox}, {oy}), correlation {score:.3f}" + ("" if score > 0.95 else "  <- LOW: pick another --band"))

# 2) Exposure match on the band.
band = valid.copy(); band[:b0] = False; band[b1:] = False
gain = orig[band].mean(0) / (gen[band].mean(0) + 1e-6)
gen = gen * gain
print("gain", np.round(gain, 3))

# 3) Mask from the difference.
diff = gaussian_filter(np.abs(gen - orig).mean(-1), 4)
m = (diff > a.thresh) & valid
m[:int(H * a.keep_above)] = False
m = binary_opening(m, iterations=3)
lab, n = label(m)
sizes = np.bincount(lab.ravel()); sizes[0] = 0
m = np.isin(lab, np.nonzero(sizes > 0.02 * sizes.max())[0])
m = binary_fill_holes(binary_closing(m, iterations=20))
m = binary_dilation(m, iterations=a.dilate)
alpha = gaussian_filter(m.astype(np.float32), a.feather)[..., None]

# 4) Grain in the swapped area only.
noise = gaussian_filter(np.random.default_rng(3).normal(0, 1, (H, W)).astype(np.float32), 0.8)
gen = gen + (noise / noise.std() * a.grain)[..., None]
out = orig * (1 - alpha) + gen * alpha
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(a.out, quality=95)
Image.fromarray((m * 255).astype(np.uint8)).save(a.out.rsplit(".", 1)[0] + "-mask.png")
print("ok", a.out, f"swapped area {m.mean() * 100:.1f}% of the frame")
