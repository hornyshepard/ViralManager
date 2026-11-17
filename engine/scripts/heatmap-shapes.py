"""The shapes behind the onboarding's glass (public/fx/onboarding-glass.js), made once, ahead of time.

Paper's Heatmap shader reads a shape that its toProcessedHeatmap() has prepared in the browser: the shape black on
white with a padding, then three blurs of it in the red (contour), green (big glow) and blue (inner glow) channels.
That blur takes seconds of the page's main thread per shape, so the same steps run here instead and the page loads
PNGs. Kept to Paper 0.0.81 (node_modules/@paper-design/shaders/dist/shaders/heatmap.js): canvas 1000 + padding,
box blurs with the window cut at the edges, the same radii and passes. Then halved, which the shader cannot tell.

    python3 engine/scripts/heatmap-shapes.py   (numpy and Pillow)
"""
import math
import pathlib

import numpy as np
from PIL import Image, ImageDraw

OUT = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'onboarding'
SIZE = 1000
MAX_BLUR = math.floor(SIZE * 0.15)          # 150
PADDING = math.ceil(MAX_BLUR * 2.5)         # 375
SUPER = 4                                    # drawn 4x larger, then reduced: smooth edges


def polygon(points):
    return lambda d, s: d.polygon([(x * s, y * s) for x, y in points], fill=0)


def regular(n, r=450, turn=-math.pi / 2):
    return [(500 + r * math.cos(turn + 2 * math.pi * k / n), 500 + r * math.sin(turn + 2 * math.pi * k / n)) for k in range(n)]


SHAPES = {
    'triangle': polygon([(500, 70), (950, 860), (50, 860)]),
    'circle': lambda d, s: d.ellipse([60 * s, 60 * s, 940 * s, 940 * s], fill=0),
    'square': polygon([(110, 110), (890, 110), (890, 890), (110, 890)]),
    'trapezoid': polygon([(270, 190), (730, 190), (960, 810), (40, 810)]),
    'diamond': polygon([(500, 40), (960, 500), (500, 960), (40, 500)]),
    'hexagon': polygon(regular(6)),
}


def box_blur(gray, radius):
    """Paper's blurGray: the mean over a (2r+1)² window, the window cut at the image's edges."""
    if radius <= 0:
        return gray.copy()
    h, w = gray.shape
    integral = np.zeros((h + 1, w + 1), dtype=np.float64)
    integral[1:, 1:] = gray.astype(np.float64).cumsum(0).cumsum(1)
    ys, xs = np.arange(h), np.arange(w)
    y1, y2 = np.clip(ys - radius, 0, h - 1), np.clip(ys + radius, 0, h - 1) + 1
    x1, x2 = np.clip(xs - radius, 0, w - 1), np.clip(xs + radius, 0, w - 1) + 1
    s = integral[y2][:, x2] - integral[y1][:, x2] - integral[y2][:, x1] + integral[y1][:, x1]
    area = (y2 - y1)[:, None] * (x2 - x1)[None, :]
    return np.round(s / area).clip(0, 255).astype(np.uint8)


def passes(gray, radius, n):
    out = gray
    for _ in range(max(1, n)):
        out = box_blur(out, radius)
    return out


def make(name, draw):
    big = Image.new('L', (SIZE * SUPER, SIZE * SUPER), 255)
    draw(ImageDraw.Draw(big), SUPER)
    shape = big.resize((SIZE, SIZE), Image.LANCZOS)
    canvas = Image.new('L', (SIZE + 2 * PADDING, SIZE + 2 * PADDING), 255)
    canvas.paste(shape, (PADDING, PADDING))
    gray = np.asarray(canvas)
    contour = passes(gray, 5, 1)
    glow = passes(gray, MAX_BLUR, 3)
    inner = passes(gray, max(1, round(0.12 * MAX_BLUR)), 3)
    rgb = Image.fromarray(np.dstack([contour, glow, inner]))
    rgb = rgb.resize((rgb.width // 2, rgb.height // 2), Image.LANCZOS)
    path = OUT / f'heat-{name}.png'
    rgb.save(path, optimize=True)
    print(f'{path.name}: {rgb.width}x{rgb.height}, {path.stat().st_size // 1024} KB')


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name, draw in SHAPES.items():
        make(name, draw)
