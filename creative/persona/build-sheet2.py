# Builds creative/persona/character-sheet-16x9.png (3840x2160) from the three generated pieces:
#   sheet2-turnaround-raw.jpg (21:9), sheet2-expressions-raw.jpg (16:9), sheet2-hands-raw.jpg (16:9).
# Free and local. Steps: put every piece on one exact background colour, take the thin dark outline off the hands,
# soften the faces (the house look), cut each head and hand out, lay them out, add a faint colour fringe and a fine grain.
import numpy as np
from PIL import Image
from scipy.ndimage import (gaussian_filter, label, find_objects, binary_dilation, distance_transform_edt)

D = "/Users/dumitrubabara/Downloads/ViralManager/creative/persona"
OUT = f"{D}/character-sheet-16x9.png"
CW, CH = 3840, 2160
BG = np.array([228, 225, 218], np.float32)  # #E4E1DA


def load(n):
    return np.asarray(Image.open(f"{D}/sheet2-{n}-raw.jpg").convert("RGB")).astype(np.float32)


def bg_weight(img):
    """1 where the pixel is the piece's flat background, 0 on the figures. Also returns the piece's background colour."""
    h, w, _ = img.shape
    c = 60
    corners = np.concatenate([img[:c, :c].reshape(-1, 3), img[:c, -c:].reshape(-1, 3), img[-c:, :c].reshape(-1, 3), img[-c:, -c:].reshape(-1, 3)])
    med = np.median(corners, axis=0)
    dist = np.sqrt(((img - med) ** 2).sum(-1))
    return np.clip((24 - dist) / 12, 0, 1), med


def on_canvas_bg(img):
    w, _ = bg_weight(img)
    w = gaussian_filter(w, 0.8)[..., None]
    return img * (1 - w) + BG * w


def remove_outline(img):
    """Takes the thin dark navy outline and finger-gap lines off a hand: each outline pixel gets the colour of the nearest skin/cuff pixel."""
    w, _ = bg_weight(img)
    shape = w < 0.5
    R, G, B = img[..., 0], img[..., 1], img[..., 2]
    lum = 0.3 * R + 0.59 * G + 0.11 * B
    navy = shape & (B > R + 8) & (lum < 140)
    navy = binary_dilation(navy, iterations=3) & shape
    valid = shape & ~navy
    _, (iy, ix) = distance_transform_edt(~valid, return_indices=True)
    out = img.copy()
    out[navy] = img[iy[navy], ix[navy]]
    return out


def soften_faces(img, faces, sigma):
    """faces: list of (cx, cy, rx, ry, nose_cx, nose_cy, nose_r) in pixels. Feathered blur over the face centre, much lighter over the nose."""
    h, w, _ = img.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    mask = np.zeros((h, w), np.float32)
    for cx, cy, rx, ry, nx, ny, nr in faces:
        x0, x1, y0, y1 = int(max(cx - 2 * rx, 0)), int(min(cx + 2 * rx, w)), int(max(cy - 2 * ry, 0)), int(min(cy + 2 * ry, h))
        sx, sy = xx[y0:y1, x0:x1], yy[y0:y1, x0:x1]
        d = np.sqrt(((sx - cx) / rx) ** 2 + ((sy - cy) / ry) ** 2)
        m = gaussian_filter(np.clip((1.15 - d) / 0.45, 0, 1), rx * 0.1)
        keep = np.exp(-(((sx - nx) ** 2 + (sy - ny) ** 2) / (2 * nr ** 2)))
        mask[y0:y1, x0:x1] = np.maximum(mask[y0:y1, x0:x1], m * (1 - 0.7 * keep))
    soft = np.stack([gaussian_filter(img[..., c], sigma) for c in range(3)], axis=-1)
    m3 = mask[..., None]
    return img * (1 - m3) + soft * m3


def pink_boxes(img, minarea):
    s = 4
    a = img[::s, ::s].astype(int)
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    m = binary_dilation((R > 170) & (G < 160) & (R - G > 70) & (B > 60), iterations=2)
    lab, _ = label(m)
    boxes = []
    for i, sl in enumerate(find_objects(lab), 1):
        if (lab[sl] == i).sum() >= minarea:
            y, x = sl
            boxes.append((x.start * s, y.start * s, x.stop * s, y.stop * s))
    return boxes


def resize(img, f):
    im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    return np.asarray(im.resize((round(im.width * f), round(im.height * f)), Image.LANCZOS)).astype(np.float32)


def paste(canvas, tile, x, y):
    h, w, _ = tile.shape
    canvas[y:y + h, x:x + w] = tile


canvas = np.tile(BG, (CH, CW, 1)).astype(np.float32)

# ---- turnaround (top band): front, three-quarter, side, back. Back view has no face to soften.
t = load("turnaround")
tb = sorted(pink_boxes(t, 300))                       # four hair boxes, left to right
fx = lambda b, dx, dy, rx, ry: (b[0] + (b[2] - b[0]) * dx, b[3] + dy, rx, ry, b[0] + (b[2] - b[0]) * dx, b[3] + dy + 20, 22)
faces = [fx(tb[0], 0.50, 50, 105, 125), fx(tb[1], 0.62, 55, 105, 125), fx(tb[2], 0.98, 40, 100, 120)]
t = soften_faces(t, faces, 2.6)
t = on_canvas_bg(t)
t = resize(t, 1150 / t.shape[0])
paste(canvas, t, (CW - t.shape[1]) // 2, 25)

# ---- expressions (bottom right): six heads, 3 x 2
e = load("expressions")
eb = pink_boxes(e, 2500)
eb = sorted(eb, key=lambda b: (b[1] > 1200, b[0]))
faces = []
for b in eb:
    w = b[2] - b[0]
    faces.append((b[0] + 0.70 * w, b[1] + 0.86 * w, 0.38 * w, 0.52 * w, b[0] + 0.79 * w, b[1] + 0.81 * w, 0.07 * w))
e = soften_faces(e, faces, 6.5)
e = on_canvas_bg(e)
H, W = e.shape[:2]
cols = [(0, W // 3), (W // 3, 2 * W // 3), (2 * W // 3, W)]
rows = [(0, 1560), (1620, H)]
se = 0.285
x0, y0 = 2000, 1235
yy_ = y0
for r, (ya, yb) in enumerate(rows):
    xx_ = x0
    for (xa, xb) in cols:
        tile = resize(e[ya:yb, xa:xb], se)
        paste(canvas, tile, xx_, yy_)
        xx_ += round((xb - xa) * se)
    yy_ += round((rows[0][1] - rows[0][0]) * se) if r == 0 else 0

# ---- hands (bottom left): six hands, 3 x 2, outline removed
hd = load("hands")
w_, _ = bg_weight(hd)
m = binary_dilation(w_[::4, ::4] < 0.5, iterations=6)
lab, n = label(m)
hb = []
for i, sl in enumerate(find_objects(lab), 1):
    if (lab[sl] == i).sum() > 3000:
        y, x = sl
        hb.append((x.start * 4, y.start * 4, x.stop * 4, y.stop * 4))
hb = sorted(hb, key=lambda b: (b[1] > 1400, b[0]))
hd = remove_outline(hd)
hd = on_canvas_bg(hd)
sh = 0.30
cell_w, cell_h = 560, 440
hx0, hy0 = 130, 1250
for i, b in enumerate(hb[:6]):
    pad = 30
    tile = resize(hd[max(b[1] - pad, 0):b[3] + pad, max(b[0] - pad, 0):b[2] + pad], sh)
    cx = hx0 + (i % 3) * cell_w + cell_w // 2
    cy = hy0 + (i // 3) * cell_h + cell_h // 2
    paste(canvas, tile, cx - tile.shape[1] // 2, cy - tile.shape[0] // 2)

# ---- finish: a faint colour fringe and a fine grain on the whole sheet
canvas[..., 0] = np.roll(canvas[..., 0], 1, axis=1)
canvas[..., 2] = np.roll(canvas[..., 2], -1, axis=1)
noise = gaussian_filter(np.random.default_rng(8).normal(0, 1, (CH, CW)).astype(np.float32), 0.45)
canvas = canvas + (noise / noise.std() * 6.0)[..., None]

Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8)).save(OUT, optimize=True)
print("saved", OUT, "hair boxes:", len(tb), len(eb), "hands:", len(hb))
