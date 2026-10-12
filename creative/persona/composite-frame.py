# Free local finish for a frame swap: keep the ORIGINAL video frame everywhere except where the person was or is,
# so the kitchen stays pixel for pixel. Steps: register the model output to the 4K frame (scale + shift found on
# the person-free top band), match its exposure on the background, build a mask from where the two differ
# (old person + new person), and blend with a feathered edge plus a little grain like the phone noise.
# Usage: python3 composite-frame.py frame-5.7s.jpg frame-5.7s-swap-v2.jpg OUT.jpg
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, binary_opening, binary_closing, binary_fill_holes, binary_dilation, label, zoom

DIR = "/Users/dumitrubabara/Downloads/ViralManager/creative/persona/video"
orig_p, gen_p, out_p = (f"{DIR}/{a}" for a in sys.argv[1:4])
orig = np.asarray(Image.open(orig_p).convert("RGB")).astype(np.float32)
gen_img = Image.open(gen_p).convert("RGB")
H, W, _ = orig.shape
TOP = int(H * 0.36)  # ceiling and upper cabinets: no person there in either image

def placed(scale, dx, dy):
    """The generated image scaled by `scale` and pasted at (dx, dy) on a canvas the size of the original."""
    g = np.asarray(gen_img.resize((round(gen_img.width * scale), round(gen_img.height * scale)), Image.LANCZOS)).astype(np.float32)
    canvas = np.zeros_like(orig); valid = np.zeros((H, W), bool)
    y0, x0 = max(dy, 0), max(dx, 0)
    y1, x1 = min(dy + g.shape[0], H), min(dx + g.shape[1], W)
    canvas[y0:y1, x0:x1] = g[y0 - dy:y1 - dy, x0 - dx:x1 - dx]; valid[y0:y1, x0:x1] = True
    return canvas, valid

# 1) Registration on a small copy, then refined at full size around the best guess.
small = 0.25
o_s = zoom(orig.mean(-1), small, order=1)[: int(TOP * small)]
best = None
for scale in np.linspace(W / gen_img.width * 0.98, H / gen_img.height * 1.02, 17):
    gw, gh = gen_img.width * scale, gen_img.height * scale
    cx, cy = round((W - gw) / 2), round((H - gh) / 2)
    gs = np.asarray(gen_img.convert("L").resize((round(gw * small), round(gh * small)), Image.BILINEAR)).astype(np.float32)
    for dx in range(-12, 13, 2):
        for dy in range(-12, 13, 2):
            ox, oy = round(cx * small) + dx, round(cy * small) + dy
            canvas = np.zeros((round(H * small), round(W * small)), np.float32); valid = np.zeros_like(canvas, bool)
            y0, x0 = max(oy, 0), max(ox, 0); y1, x1 = min(oy + gs.shape[0], canvas.shape[0]), min(ox + gs.shape[1], canvas.shape[1])
            canvas[y0:y1, x0:x1] = gs[y0 - oy:y1 - oy, x0 - ox:x1 - ox]; valid[y0:y1, x0:x1] = True
            c, v = canvas[: o_s.shape[0], : o_s.shape[1]], valid[: o_s.shape[0], : o_s.shape[1]]
            a, b = o_s[v] - o_s[v].mean(), c[v] - c[v].mean()
            score = (a * b).sum() / np.sqrt((a * a).sum() * (b * b).sum() + 1e-6)
            if best is None or score > best[0]:
                best = (score, scale, round(ox / small), round(oy / small))
score, scale, ox, oy = best
gen, valid = placed(scale, ox, oy)
print(f"registration: scale {scale:.4f}, offset ({ox}, {oy}), correlation {score:.3f}")

# 2) Exposure match on the person-free top band (per channel gain).
band = valid.copy(); band[TOP:] = False
gain = orig[band].mean(0) / (gen[band].mean(0) + 1e-6)
gen = gen * gain
print("gain", np.round(gain, 3))

# 3) Mask = where the images really differ (her outline, his outline), cleaned, filled, feathered.
diff = gaussian_filter(np.abs(gen - orig).mean(-1), 4)
m = (diff > 10) & valid
m[:int(H * 0.30)] = False  # nothing changes above the head
m = binary_opening(m, iterations=3)
lab, n = label(m)
sizes = np.bincount(lab.ravel()); sizes[0] = 0
m = np.isin(lab, np.nonzero(sizes > 0.02 * sizes.max())[0])
m = binary_fill_holes(binary_closing(m, iterations=20))
# Wide margin: the shadow side of her arms is close to the cabinets in tone and must still be covered.
m = binary_dilation(m, iterations=45)
alpha = gaussian_filter(m.astype(np.float32), 14)[..., None]

# 4) The model output is softer than the 4K phone frame: add fine grain only inside the swapped area.
noise = gaussian_filter(np.random.default_rng(3).normal(0, 1, (H, W)).astype(np.float32), 0.8)
gen = gen + (noise / noise.std() * 3.0)[..., None]
out = orig * (1 - alpha) + gen * alpha
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(out_p, quality=95)
Image.fromarray((m * 255).astype(np.uint8)).save(out_p.replace(".jpg", "-mask.png"))
print("ok", out_p, f"swapped area {m.mean() * 100:.1f}% of the frame")
