"""Free local finishing for Fred May's raw sheets (PS2 house look, as for sheet v2), 11 Oct 2026.
  finish-sheets.py <raw.jpg> <out.jpg> [--face 0.014] [--hands]
- faces: every pink buzzcut is found; the skin under it gets a masked blur (only skin mixes with skin, so the outline
  stays hard). Strength = share of the hair width (0.014 = the house look; emotion sheets use less so they still read).
- --hands: thin dark navy outline lines are replaced by the nearest skin/cuff colour (big dark areas such as a phone stay).
- whole picture: a faint colour fringe and a fine film grain (seed 8)."""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import (gaussian_filter, label, find_objects, binary_dilation, binary_opening, binary_closing,
                           binary_fill_holes, distance_transform_edt)

src, out = sys.argv[1], sys.argv[2]
face_k = float(sys.argv[sys.argv.index("--face") + 1]) if "--face" in sys.argv else 0.010
img = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
H, W, _ = img.shape
R, G, B = img[..., 0], img[..., 1], img[..., 2]
corners = np.concatenate([img[:40, :40].reshape(-1, 3), img[:40, -40:].reshape(-1, 3), img[-40:, :40].reshape(-1, 3), img[-40:, -40:].reshape(-1, 3)])
bgc = np.median(corners, axis=0)
is_bg = np.sqrt(((img - bgc) ** 2).sum(-1)) < 22

if "--hands" in sys.argv:
    lum = 0.3 * R + 0.59 * G + 0.11 * B
    navy = ~is_bg & (B > R + 8) & (lum < 140)
    thin = navy & ~binary_opening(navy, iterations=4)
    thin = binary_dilation(thin, iterations=2) & ~is_bg
    valid = ~is_bg & ~thin
    _, (iy, ix) = distance_transform_edt(~valid, return_indices=True)
    img[thin] = img[iy[thin], ix[thin]]
    print("hands: outline pixels replaced", int(thin.sum()))

if "--edges" in sys.argv:
    # a thin darker contour along the outside edge of the shapes (a drawn outline): each pixel in the outer band that is
    # clearly darker than the colour just inside gets that inside colour, so the edge becomes a clean colour change
    from scipy.ndimage import binary_erosion
    shape = binary_dilation(~is_bg, iterations=1)
    band_w = max(3, round(W / 1100))
    inner = binary_erosion(shape, iterations=band_w)
    band = shape & ~inner
    _, (iy, ix) = distance_transform_edt(~inner, return_indices=True)
    lum = 0.3 * img[..., 0] + 0.59 * img[..., 1] + 0.11 * img[..., 2]
    inside = img[iy, ix]
    lum_in = 0.3 * inside[..., 0] + 0.59 * inside[..., 1] + 0.11 * inside[..., 2]
    dark = band & (lum < lum_in - 12) & (lum > 40)
    img[dark] = inside[dark]
    print("edges: outline pixels replaced", int(dark.sum()))

if face_k > 0:
    s = 4
    a = img[::s, ::s]
    pink = (a[..., 0] > 170) & (a[..., 1] < 160) & (a[..., 0] - a[..., 1] > 70) & (a[..., 2] > 60)
    lab, _ = label(binary_dilation(pink, iterations=2))
    skin = ~is_bg & (R > 140) & (R > G) & (G > B) & (R - B > 35) & (R - G < 70)
    mask = np.zeros((H, W), np.float32)
    sig_map = []
    for i, sl in enumerate(find_objects(lab), 1):
        if (lab[sl] == i).sum() < 150:
            continue
        y0, y1, x0, x1 = sl[0].start * s, sl[0].stop * s, sl[1].start * s, sl[1].stop * s
        w = x1 - x0
        ry0, ry1 = int(y0 + 0.25 * (y1 - y0)), int(min(H, y1 + 0.95 * w))
        rx0, rx1 = int(max(0, x0 - 0.3 * w)), int(min(W, x1 + 0.3 * w))
        sig_map.append((ry0, ry1, rx0, rx1, max(1.2, face_k * w)))
    done = 0
    for ry0, ry1, rx0, rx1, sig in sig_map:
        # the face = skin plus everything it encloses (eyes, brows, mouth), so the features melt into the skin
        m = binary_closing(skin[ry0:ry1, rx0:rx1], iterations=max(2, int(sig * 2)))
        m = binary_fill_holes(m) & ~is_bg[ry0:ry1, rx0:rx1]
        m = m.astype(np.float32)
        if m.sum() < 50:
            continue
        crop = img[ry0:ry1, rx0:rx1]
        num = np.stack([gaussian_filter(crop[..., c] * m, sig) for c in range(3)], -1)
        den = gaussian_filter(m, sig)[..., None] + 1e-6
        soft = num / den
        mm = gaussian_filter(m, 1.0)[..., None]
        img[ry0:ry1, rx0:rx1] = crop * (1 - mm) + soft * mm
        done += 1
    print(f"faces softened: {done} (k={face_k})")

# fringe (about 1 px per 3000 px of width) and fine grain
shift = max(1, round(W / 3200))
img[..., 0] = np.roll(img[..., 0], shift, axis=1)
img[..., 2] = np.roll(img[..., 2], -shift, axis=1)
noise = gaussian_filter(np.random.default_rng(8).normal(0, 1, (H, W)).astype(np.float32), 0.5)
img = img + (noise / noise.std() * 5.5)[..., None]
Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(out, quality=93, subsampling=0)
print("saved", out, W, H)
