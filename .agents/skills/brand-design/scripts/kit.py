"""Piece kit for brand-design (Gate 3, the aesthetic lab): font measuring, SVG text that lands as live text in Figma (letter by letter when
tracked, because Figma drops SVG letter-spacing), period shapes, and image prep. All clipping and filters are baked
into the PNG/JPEG here, because clipPath and SVG filters do not survive the Figma import.

Fonts: put the TTFs in <job>/fonts/ named <FamilyNoSpaces>-<weight>.ttf (e.g. JuliusSansOne-400.ttf,
SchibstedGrotesk-800.ttf), then call kit.use_fonts("<job>/fonts") once. Google Fonts serves them free.
Worked example: creative/studio/figma-artworks/2026-12-01-cari-test/build_duetje.py and build_lichtlek.py."""
import base64
import glob
import io
import math
import os
import random

import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFilter

FONT_DIR = [os.path.join(os.getcwd(), "fonts")]


def use_fonts(path):
    FONT_DIR[0] = os.path.abspath(path)
    _cache.clear()


def _font_file(fam, wt):
    base = fam.replace(" ", "")
    for w in (wt, 400):
        p = os.path.join(FONT_DIR[0], f"{base}-{w}.ttf")
        if os.path.exists(p):
            return p
    hits = sorted(glob.glob(os.path.join(FONT_DIR[0], f"{base}-*.ttf")))
    if hits:
        return hits[0]
    raise FileNotFoundError(f"no {base}-{wt}.ttf in {FONT_DIR[0]} (download it from Google Fonts first)")


_cache = {}


def font(fam, wt=400):
    key = (fam, wt)
    if key not in _cache:
        f = TTFont(_font_file(fam, wt))
        _cache[key] = (f.getBestCmap(), f["hmtx"].metrics, f["head"].unitsPerEm,
                       f["hhea"].ascent, f["hhea"].descent)
    return _cache[key]


def adv(ch, fam, size, wt=400):
    cmap, hmtx, upm, *_ = font(fam, wt)
    g = cmap.get(ord(ch)) or cmap.get(ord("?"))
    return hmtx[g][0] * size / upm


def width(s, fam, size, wt=400, track=0.0):
    return sum(adv(c, fam, size, wt) for c in s) + track * size * max(len(s) - 1, 0)


def ff(fam):
    """font-family attribute value. A family with a word that starts with a digit (Source Sans 3, M PLUS 1p) is not a
    valid unquoted CSS name, so browsers drop it silently; quote those."""
    return f"'{fam}'" if any(w[:1].isdigit() for w in fam.split()) else fam


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


_id = [0]


def nid(p):
    _id[0] += 1
    return f"{p}-{_id[0]}"


def tid(name, wt):
    """Text layer id. Figma's SVG import keeps the family but rounds every weight to Regular or Bold, so a weight other
    than 400 rides in the layer name (".w300") and reference/figma-fix-weights.js puts it back after the import."""
    return nid(name) + (f".w{wt}" if wt != 400 else "")


def text(s, x, y, fam, size, fill, wt=400, anchor="start", track=0.0, opacity=1.0, rotate=0, name=None):
    """Live text. track in em. anchor start|middle|end resolved by measuring (Figma ignores text-anchor)."""
    w = width(s, fam, size, wt, track)
    x0 = x - (w / 2 if anchor == "middle" else w if anchor == "end" else 0)
    tr = f' transform="rotate({rotate} {x} {y})"' if rotate else ""
    op = f' opacity="{opacity}"' if opacity < 1 else ""
    if track and len(s) > 1:
        out, cx = [], x0
        for c in s:
            if c != " ":
                out.append(f'<text id="{tid(name or "t", wt)}" x="{cx:.1f}" y="{y:.1f}" font-family="{ff(fam)}" font-weight="{wt}" '
                           f'font-size="{size}" fill="{fill}">{esc(c)}</text>')
            cx += adv(c, fam, size, wt) + track * size
        return f'<g id="{nid(name or "tracked")}"{tr}{op}>' + "".join(out) + "</g>"
    return (f'<text id="{tid(name or "t", wt)}" x="{x0:.1f}" y="{y:.1f}" font-family="{ff(fam)}" font-weight="{wt}" '
            f'font-size="{size}" fill="{fill}"{tr}{op}>{esc(s)}</text>')


def bouncy(s, x, y, fam, size, colours, outline=None, ow=6, shadow=None, sdx=7, sdy=7, rot=-6, jitter=10,
           anchor="middle", seed=1, name="bouncy"):
    """Curly Girly lettering: each letter its own colour, own bounce and tilt; white outline as 8 offset copies,
    a hard offset shadow behind (both survive the Figma import as plain text layers)."""
    rnd = random.Random(seed)
    w = width(s, fam, size)
    x0 = x - (w / 2 if anchor == "middle" else 0)
    letters, cx, k = [], x0, 0
    for c in s:
        a = adv(c, fam, size)
        if c != " ":
            letters.append((c, cx, y + rnd.uniform(-jitter, jitter), rnd.uniform(-7, 7), colours[k % len(colours)]))
            k += 1
        cx += a
    layers = []

    def put(dx, dy, col, tag):
        g = []
        for c, lx, ly, r, _ in letters:
            g.append(f'<text id="{nid(tag)}" x="{lx + dx:.1f}" y="{ly + dy:.1f}" font-family="{ff(fam)}" font-size="{size}" '
                     f'fill="{col}" transform="rotate({r:.1f} {lx + a_half(c, fam, size):.1f} {ly:.1f})">{esc(c)}</text>')
        return "".join(g)
    if shadow:
        layers.append(f'<g id="{nid(name + "-shadow")}">' + put(sdx, sdy, shadow, "sh") + "</g>")
    if outline:
        offs = [(math.cos(t) * ow, math.sin(t) * ow) for t in [i * math.pi / 4 for i in range(8)]]
        layers.append(f'<g id="{nid(name + "-outline")}">' + "".join(put(dx, dy, outline, "ol") for dx, dy in offs) + "</g>")
    fills = "".join(
        f'<text id="{nid("l")}" x="{lx:.1f}" y="{ly:.1f}" font-family="{ff(fam)}" font-size="{size}" fill="{col}" '
        f'transform="rotate({r:.1f} {lx + a_half(c, fam, size):.1f} {ly:.1f})">{esc(c)}</text>'
        for c, lx, ly, r, col in letters)
    layers.append(f'<g id="{nid(name + "-fill")}">' + fills + "</g>")
    return f'<g id="{nid(name)}" transform="rotate({rot} {x} {y})">' + "".join(layers) + "</g>"


def a_half(c, fam, size):
    return adv(c, fam, size) / 2


# ---------- shapes ----------
def star_path(cx, cy, r, points=5, inner=0.45, rot=-90):
    pts = []
    for i in range(points * 2):
        rr = r if i % 2 == 0 else r * inner
        t = math.radians(rot + i * 180 / points)
        pts.append(f"{cx + rr * math.cos(t):.1f},{cy + rr * math.sin(t):.1f}")
    return "M" + " L".join(pts) + " Z"


def heart_path(cx, cy, s):
    # s = half width
    return (f"M{cx:.1f},{cy + s * 0.95:.1f} C{cx - s * 1.35:.1f},{cy + s * 0.05:.1f} {cx - s * 0.95:.1f},{cy - s * 1.0:.1f} "
            f"{cx:.1f},{cy - s * 0.42:.1f} C{cx + s * 0.95:.1f},{cy - s * 1.0:.1f} {cx + s * 1.35:.1f},{cy + s * 0.05:.1f} "
            f"{cx:.1f},{cy + s * 0.95:.1f} Z")


def daisy(cx, cy, r, petal, centre, rot=0, n=5, op=1.0, name="daisy"):
    out = [f'<g id="{nid(name)}" opacity="{op}">']
    for i in range(n):
        t = rot + i * 360 / n
        out.append(f'<ellipse id="{nid("petal")}" cx="{cx:.1f}" cy="{cy - r * 0.55:.1f}" rx="{r * 0.36:.1f}" ry="{r * 0.55:.1f}" '
                   f'fill="{petal}" transform="rotate({t:.1f} {cx:.1f} {cy:.1f})"/>')
    out.append(f'<circle id="{nid("centre")}" cx="{cx:.1f}" cy="{cy:.1f}" r="{r * 0.3:.1f}" fill="{centre}"/>')
    return "".join(out) + "</g>"


def scallop_frame(x, y, w, h, r, fill):
    """Wavy/scalloped border as circles along the edges (simple, imports as ellipses)."""
    out = [f'<g id="{nid("scallop")}">']
    n = int(w / (r * 1.6))
    for i in range(n + 1):
        px = x + i * w / n
        out.append(f'<circle cx="{px:.1f}" cy="{y:.1f}" r="{r}" fill="{fill}"/><circle cx="{px:.1f}" cy="{y + h:.1f}" r="{r}" fill="{fill}"/>')
    m = int(h / (r * 1.6))
    for i in range(1, m):
        py = y + i * h / m
        out.append(f'<circle cx="{x:.1f}" cy="{py:.1f}" r="{r}" fill="{fill}"/><circle cx="{x + w:.1f}" cy="{py:.1f}" r="{r}" fill="{fill}"/>')
    return "".join(out) + "</g>"


def sprinkles(seed, box, n, colours, kinds=("star", "heart", "dot"), size=(8, 20), avoid=()):
    rnd = random.Random(seed)
    x0, y0, x1, y1 = box
    out = [f'<g id="{nid("sprinkles")}">']
    placed = 0
    tries = 0
    while placed < n and tries < n * 50:
        tries += 1
        x, y = rnd.uniform(x0, x1), rnd.uniform(y0, y1)
        if any(ax0 < x < ax1 and ay0 < y < ay1 for ax0, ay0, ax1, ay1 in avoid):
            continue
        s = rnd.uniform(*size)
        k = rnd.choice(kinds)
        c = rnd.choice(colours)
        if k == "star":
            out.append(f'<path id="{nid("star")}" d="{star_path(x, y, s, rot=rnd.uniform(-110, -70))}" fill="{c}"/>')
        elif k == "heart":
            out.append(f'<path id="{nid("heart")}" d="{heart_path(x, y, s * 0.8)}" fill="{c}"/>')
        else:
            out.append(f'<circle id="{nid("dot")}" cx="{x:.1f}" cy="{y:.1f}" r="{s * 0.35:.1f}" fill="{c}"/>')
        placed += 1
    return "".join(out) + "</g>"


# ---------- images ----------
def datauri(im, fmt="JPEG", q=86):
    b = io.BytesIO()
    if fmt == "JPEG":
        im.convert("RGB").save(b, "JPEG", quality=q, optimize=True)
    else:
        im.save(b, "PNG", optimize=True)
    return f"data:image/{fmt.lower()};base64," + base64.b64encode(b.getvalue()).decode()


def cover(path, w, h, focus=(0.5, 0.5), scale=1.0):
    im = Image.open(path).convert("RGB")
    r = max(w / im.width, h / im.height) * scale
    im = im.resize((max(w, int(im.width * r + 0.5)), max(h, int(im.height * r + 0.5))), Image.LANCZOS)
    fx, fy = focus
    left = int((im.width - w) * fx)
    top = int((im.height - h) * fy)
    return im.crop((left, top, left + w, top + h))


def image(im, x, y, w, h, fmt="JPEG", name="photo"):
    return (f'<image id="{nid(name)}" x="{x}" y="{y}" width="{w}" height="{h}" href="{datauri(im, fmt)}" '
            f'preserveAspectRatio="none"/>')


def golden_fade(im, warm=15, leak=True, seed=3):
    """The boho 'Golden Fade' preset from the decode, section 7: temperature +15, contrast -20, blacks +35,
    highlights -30, saturation -15, split tone highlights #F2C27A / shadows #4A6B6B, grain 30, vignette -15,
    optional amber light leak from one corner."""
    a = np.asarray(im.convert("RGB")).astype(float) / 255
    a[..., 0] *= 1 + warm / 250
    a[..., 2] *= 1 - warm / 180
    a = 0.5 + (a - 0.5) * 0.8
    lum = a.mean(-1, keepdims=True)
    a = lum + (a - lum) * 0.85
    hi = np.array([0xF2, 0xC2, 0x7A]) / 255
    sh = np.array([0x4A, 0x6B, 0x6B]) / 255
    l2 = a.mean(-1, keepdims=True)
    a = a * (1 - 0.25 * l2) + hi * 0.25 * l2
    a = a * (1 - 0.15 * (1 - l2)) + sh * 0.15 * (1 - l2)
    a = np.where(a > 0.8, 0.8 + (a - 0.8) * 0.7, a)
    a = 30 / 255 + a * (238 - 30) / 255
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.sqrt(((xx - w / 2) / (w / 2)) ** 2 + ((yy - h / 2) / (h / 2)) ** 2)
    a *= (1 - 0.15 * np.clip(d - 0.55, 0, 1))[..., None]
    if leak:
        dl = np.sqrt((xx / w) ** 2 + (yy / h) ** 2)
        g = np.clip(1 - dl / 0.75, 0, 1)[..., None] ** 1.6
        lc = np.array([0xF2, 0xA0, 0x40]) / 255
        a = 1 - (1 - a) * (1 - lc * g * 0.42)
    rng = np.random.default_rng(seed)
    a += rng.normal(0, 0.035, (h, w, 1))
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8"))


def gradient_map(im, stops):
    """Map luminance to a list of (pos, hex) stops."""
    g = np.asarray(im.convert("L")).astype(float) / 255
    pos = np.array([p for p, _ in stops])
    cols = np.array([[int(c[i:i + 2], 16) for i in (1, 3, 5)] for _, c in stops], float)
    out = np.stack([np.interp(g, pos, cols[:, k]) for k in range(3)], -1)
    return Image.fromarray(out.astype("uint8"))


def heart_mask(w, h, pad=0):
    m = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(m)
    pts = []
    for i in range(400):
        t = i / 400 * 2 * math.pi
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((w / 2 + x * (w / 2 - pad) / 17, h * 0.46 - y * (h / 2 - pad) / 17))
    d.polygon(pts, fill=255)
    return m


def sticker(im, mask, border=14, border_col=(255, 255, 255), shadow=None):
    """Die-cut sticker: picture inside the mask, a white border around it, optional hard offset shadow."""
    w, h = mask.size
    big = mask.filter(ImageFilter.MaxFilter(border * 2 + 1))
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    if shadow:
        col, dx, dy = shadow
        sh = Image.new("RGBA", (w, h), col + (255,))
        sm = Image.new("L", (w, h), 0)
        sm.paste(big, (dx, dy))
        out.paste(sh, (0, 0), sm)
    out.paste(Image.new("RGBA", (w, h), border_col + (255,)), (0, 0), big)
    out.paste(im.convert("RGBA").resize((w, h)), (0, 0), mask)
    return out


def frame(w, h, body, name, bg):
    return (f'<meta charset="utf-8"><div style="line-height:0;width:{w}px;height:{h}px"><svg xmlns="http://www.w3.org/2000/svg" id="{name}" '
            f'width="{w}" height="{h}" viewBox="0 0 {w} {h}"><rect id="{nid("bg")}" x="0" y="0" width="{w}" height="{h}" '
            f'fill="{bg}"/>{body}</svg></div>')


def curly_grade(im):
    """Curly Girly photo preset from the decode, section 7: temperature +8, tint +15 (magenta), exposure +0.3,
    contrast -10, highlights -15, shadows +25, blacks +10, saturation +10, vibrance +20,
    split tone highlights #F6DFEB / shadows #7E4C67, grain 5."""
    a = np.asarray(im.convert("RGB")).astype(float) / 255
    a[..., 0] *= 1.04; a[..., 2] *= 0.97; a[..., 1] *= 0.95; a[..., 0] *= 1.02; a[..., 2] *= 1.03
    a = np.clip(a * 1.12, 0, 1)
    a = 0.5 + (a - 0.5) * 0.9
    a = np.where(a < 0.35, a + (0.35 - a) * 0.3, a)
    a = np.where(a > 0.85, 0.85 + (a - 0.85) * 0.8, a)
    a = 0.05 + a * 0.95
    lum = a.mean(-1, keepdims=True)
    sat = np.abs(a - lum).mean(-1, keepdims=True)
    a = lum + (a - lum) * (1.1 + 0.25 * (1 - np.clip(sat * 4, 0, 1)))
    hi = np.array([0xF6, 0xDF, 0xEB]) / 255
    sh = np.array([0x7E, 0x4C, 0x67]) / 255
    l2 = np.clip(a.mean(-1, keepdims=True), 0, 1)
    a = a * (1 - 0.22 * l2) + hi * 0.22 * l2
    a = a * (1 - 0.18 * (1 - l2)) + sh * 0.18 * (1 - l2)
    rng = np.random.default_rng(5)
    a += rng.normal(0, 0.012, a.shape[:2] + (1,))
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8"))


def golden_fade_v2(im, seed=3, leak=True):
    """Boho 'Golden Fade' as corrected by the blind test of 1 Dec 2026: the first preset made pieces 99-100% warm
    and 'muddy', while the gallery keeps ~20% cool (teal skies, teal-orange cross-process). Keeps the sky, splits
    shadows #3F6F70 / highlights #F2B65A at 30, saturation -5, lifted blacks, grain, optional amber leak."""
    a = np.asarray(im.convert("RGB")).astype(float) / 255
    a = 0.5 + (a - 0.5) * 0.85
    lum = a.mean(-1, keepdims=True)
    a = lum + (a - lum) * 0.95
    hi = np.array([0xF2, 0xB6, 0x5A]) / 255
    sh = np.array([0x3F, 0x6F, 0x70]) / 255
    l2 = a.mean(-1, keepdims=True)
    a = a * (1 - 0.30 * l2 ** 1.5) + hi * 0.30 * l2 ** 1.5
    a = a * (1 - 0.30 * (1 - l2) ** 1.5) + sh * 0.30 * (1 - l2) ** 1.5
    a = 26 / 255 + a * (240 - 26) / 255
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    if leak:
        dl = np.sqrt((xx / w) ** 2 + (yy / h) ** 2)
        g = np.clip(1 - dl / 0.7, 0, 1)[..., None] ** 1.8
        a = 1 - (1 - a) * (1 - np.array([0xF2, 0xA0, 0x40]) / 255 * g * 0.35)
    a += np.random.default_rng(seed).normal(0, 0.03, (h, w, 1))
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8"))


def print_finish(im, kind="grain", amount=0.04, cell=6, seed=7):
    """The finish step the blind test asked for: period pieces were printed or scanned, flat vector gives a pastiche
    away. kind: 'grain' (film/print noise), 'halftone' (dot screen on the luminance), 'scan' (grain + slight blur +
    faint paper warmth). Use it on any baked raster layer (photo, sticker, painted fill)."""
    rgba = im.convert("RGBA")
    alpha = rgba.split()[-1]
    a = np.asarray(rgba.convert("RGB")).astype(float) / 255
    h, w = a.shape[:2]
    rng = np.random.default_rng(seed)
    if kind in ("grain", "scan"):
        a += rng.normal(0, amount, (h, w, 1))
        if kind == "scan":
            a = a * 0.97 + np.array([0.03, 0.025, 0.0])
    if kind == "halftone":
        lum = a.mean(-1)
        yy, xx = np.mgrid[0:h, 0:w]
        cx, cy = (xx % cell) - cell / 2, (yy % cell) - cell / 2
        r = np.sqrt(cx ** 2 + cy ** 2) / (cell / 2)
        dot = (r < np.sqrt(1 - lum) * 1.1).astype(float)[..., None]
        a = a * (1 - amount * 4 * dot)
    out = Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8"))
    if kind == "scan":
        out = out.filter(ImageFilter.GaussianBlur(0.4))
    out.putalpha(alpha)
    return out if im.mode == "RGBA" else out.convert("RGB")


# ---------- gloss (Frutiger Aero, Y2K, Aqua, any glossy-era look) ----------
# SVG gradients (linear and radial, with stop-opacity) survive the Figma import as real gradient fills, so gloss,
# glass and glow stay editable. Filters (blur, bloom) do not: bake those into the raster with bloom() / frosted().

def _stops(stops):
    out = []
    for s in stops:
        off, col, op = (s + (1,))[:3] if len(s) == 2 else s
        out.append(f'<stop offset="{off}" stop-color="{col}" stop-opacity="{op}"/>')
    return "".join(out)


def lin(gid, stops, x1=0, y1=0, x2=0, y2=1):
    """<linearGradient> in objectBoundingBox units; stops = [(offset, hex, opacity), ...]."""
    return (f'<linearGradient id="{gid}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">{_stops(stops)}</linearGradient>')


def rad(gid, stops, cx=0.5, cy=0.5, r=0.5, fx=None, fy=None):
    f = f' fx="{fx}" fy="{fy}"' if fx is not None else ""
    return f'<radialGradient id="{gid}" cx="{cx}" cy="{cy}" r="{r}"{f}>{_stops(stops)}</radialGradient>'


def glow(cx, cy, rx, ry, col="#FFFFFF", op=0.6, name="glow"):
    """Soft glow without a filter: an ellipse filled with a radial gradient from col at op to transparent."""
    g = nid("g-glow")
    return (f'<defs>{rad(g, [(0, col, op), (0.45, col, op * 0.45), (1, col, 0)])}</defs>'
            f'<ellipse id="{nid(name)}" cx="{cx:.1f}" cy="{cy:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="url(#{g})"/>')


def glass_orb(cx, cy, r, rim="#41B4E3", deep="#1F477C", name="orb"):
    """Glass sphere: clear centre, tinted rim, white specular crescent over the top ~45%, bright caustic at the
    bottom, hairline rim, hot spot. Put content behind it (an orb_lens() picture, a logo) and it reads as inside."""
    a, b, c, d, e = (nid("g-orb") for _ in range(5))
    return (f'<g id="{nid(name)}"><defs>'
            + rad(a, [(0, "#FFFFFF", 0.02), (0.62, rim, 0.10), (0.88, rim, 0.45), (1, deep, 0.75)])
            + lin(b, [(0, "#FFFFFF", 0.92), (0.55, "#FFFFFF", 0.35), (1, "#FFFFFF", 0.0)])
            + rad(c, [(0, "#FFFFFF", 0.85), (0.5, "#E0F4FF", 0.35), (1, "#E0F4FF", 0)])
            + rad(d, [(0, rim, 0.0), (0.82, rim, 0.0), (0.94, "#FFFFFF", 0.35), (1, rim, 0)])
            + rad(e, [(0, "#FFFFFF", 0.95), (1, "#FFFFFF", 0)])
            + f'</defs><circle id="{nid("orb-body")}" cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="url(#{a})"/>'
            f'<circle id="{nid("orb-halo")}" cx="{cx:.1f}" cy="{cy:.1f}" r="{r * 1.06:.1f}" fill="url(#{d})"/>'
            f'<ellipse id="{nid("orb-caustic")}" cx="{cx:.1f}" cy="{cy + r * 0.66:.1f}" rx="{r * 0.55:.1f}" ry="{r * 0.2:.1f}" fill="url(#{c})"/>'
            f'<ellipse id="{nid("orb-specular")}" cx="{cx:.1f}" cy="{cy - r * 0.46:.1f}" rx="{r * 0.74:.1f}" ry="{r * 0.44:.1f}" fill="url(#{b})"/>'
            f'<ellipse id="{nid("orb-hotspot")}" cx="{cx - r * 0.34:.1f}" cy="{cy - r * 0.6:.1f}" rx="{r * 0.13:.1f}" ry="{r * 0.07:.1f}" '
            f'fill="url(#{e})" transform="rotate(-28 {cx - r * 0.34:.1f} {cy - r * 0.6:.1f})"/>'
            f'<circle id="{nid("orb-rim")}" cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="none" stroke="#FFFFFF" '
            f'stroke-opacity="0.7" stroke-width="{max(1.5, r * 0.012):.1f}"/></g>')


def bubble(cx, cy, r, name="bubble"):
    """Soap bubble: near-clear body, white rim, a small curved highlight."""
    a = nid("g-bub")
    return (f'<g id="{nid(name)}"><defs>{rad(a, [(0, "#FFFFFF", 0.0), (0.75, "#FFFFFF", 0.06), (1, "#E0F4FF", 0.4)])}</defs>'
            f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="url(#{a})" stroke="#FFFFFF" stroke-opacity="0.75" '
            f'stroke-width="{max(1.2, r * 0.05):.1f}"/>'
            f'<ellipse cx="{cx - r * 0.35:.1f}" cy="{cy - r * 0.42:.1f}" rx="{r * 0.28:.1f}" ry="{r * 0.13:.1f}" fill="#FFFFFF" '
            f'fill-opacity="0.85" transform="rotate(-35 {cx - r * 0.35:.1f} {cy - r * 0.42:.1f})"/></g>')


def light_ribbon(x0, y0, x1, y1, bend=180, lines=14, spread=90, col="#FFFFFF", seed=2, name="ribbon"):
    """Aurora / Harmony light ribbon: a soft wide band plus fine parallel hairlines sweeping from (x0,y0) to (x1,y1)
    as an S-curve. Lower-left to upper-right is the period default."""
    rnd = random.Random(seed)

    def path(o, sk=0.0):
        mx1, mx2 = x0 + (x1 - x0) * 0.35, x0 + (x1 - x0) * 0.68
        return (f"M{x0:.1f},{y0 + o:.1f} C{mx1:.1f},{y0 + o - bend * (1 + sk):.1f} {mx2:.1f},{y1 + o + bend * (1 - sk):.1f} "
                f"{x1:.1f},{y1 + o:.1f}")
    out = [f'<g id="{nid(name)}" fill="none" stroke="{col}" stroke-linecap="round">']
    for w, op in ((spread * 1.6, 0.05), (spread * 1.0, 0.07), (spread * 0.55, 0.10), (spread * 0.25, 0.16)):
        out.append(f'<path id="{nid("band")}" d="{path(spread * 0.5)}" stroke-width="{w:.0f}" stroke-opacity="{op}"/>')
    for i in range(lines):
        o = i * spread / max(lines - 1, 1)
        out.append(f'<path id="{nid("hair")}" d="{path(o, rnd.uniform(-0.12, 0.12))}" stroke-width="{rnd.uniform(0.8, 2.6):.1f}" '
                   f'stroke-opacity="{rnd.uniform(0.18, 0.7):.2f}"/>')
    return "".join(out) + "</g>"


def gloss_pill(x, y, w, h, label, fam, size, wt=600, top="#6BC4F0", bottom="#1F6FD0", text_col="#FFFFFF", name="button"):
    """Glossy pill button: vertical gradient, white highlight over the top half, 1 px white inner stroke, soft shadow
    as a blurred-looking stack of translucent rounded rects (no filter needed)."""
    a, b = nid("g-pill"), nid("g-hl")
    r = h / 2
    sh = "".join(f'<rect x="{x - k:.1f}" y="{y + 6 + k * 0.6:.1f}" width="{w + 2 * k:.1f}" height="{h:.1f}" rx="{r + k:.1f}" '
                 f'fill="#00285A" fill-opacity="0.045"/>' for k in (0, 4, 8, 12))
    tw = width(label, fam, size, wt)
    return (f'<g id="{nid(name)}"><defs>{lin(a, [(0, top), (1, bottom)])}'
            f'{lin(b, [(0, "#FFFFFF", 0.75), (1, "#FFFFFF", 0.08)])}</defs>{sh}'
            f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{r:.1f}" fill="url(#{a})"/>'
            f'<rect x="{x + 4:.1f}" y="{y + 3:.1f}" width="{w - 8:.1f}" height="{h * 0.48:.1f}" rx="{r - 3:.1f}" fill="url(#{b})"/>'
            f'<rect x="{x + 0.5:.1f}" y="{y + 0.5:.1f}" width="{w - 1:.1f}" height="{h - 1:.1f}" rx="{r:.1f}" fill="none" '
            f'stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="1.5"/>'
            + text(label, x + w / 2 - tw / 2, y + h / 2 + size * 0.35, fam, size, text_col, wt, name="label") + "</g>")


def aero_grade(im):
    """Frutiger Aero photo preset (decode section 7): cool and slightly green WB, exposure +0.3, contrast +10,
    shadows +25, vibrance +35 pushed into blue/aqua/green, greens toward lime, orange/magenta down, split tone
    highlights #E0F4FF / shadows #1F477C, no grain, then bloom()."""
    import colorsys  # noqa: F401  (kept simple: HSV through PIL)
    a = np.asarray(im.convert("RGB")).astype(float) / 255
    a[..., 0] *= 0.95
    a[..., 2] *= 1.05
    a[..., 1] *= 1.01
    a = np.clip(a * 1.18, 0, 1)
    a = 0.5 + (a - 0.5) * 1.1
    a = np.where(a < 0.3, a + (0.3 - a) * 0.25, a)
    hsv = np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8")).convert("HSV")).astype(float)
    hdeg = hsv[..., 0] * 360 / 255
    s = hsv[..., 1] / 255
    cool = ((hdeg > 70) & (hdeg < 250)).astype(float)
    warm = ((hdeg < 45) | (hdeg > 280)).astype(float)
    s = np.clip(s * (1 + 0.45 * cool * (1 - s)) * (1 - 0.25 * warm), 0, 1)
    green = ((hdeg > 70) & (hdeg < 160)).astype(float)
    hdeg = hdeg - 12 * green
    hsv[..., 0] = (hdeg % 360) * 255 / 360
    hsv[..., 1] = s * 255
    a = np.asarray(Image.fromarray(hsv.astype("uint8"), "HSV").convert("RGB")).astype(float) / 255
    hi, sh = np.array([0xE0, 0xF4, 0xFF]) / 255, np.array([0x1F, 0x47, 0x7C]) / 255
    l2 = a.mean(-1, keepdims=True)
    a = a * (1 - 0.12 * l2) + hi * 0.12 * l2
    a = a * (1 - 0.15 * (1 - l2)) + sh * 0.15 * (1 - l2)
    return bloom(Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8")))


def bloom(im, radius=30, amount=0.25):
    """Screen-blend a blurred copy: the soft glow of glossy-era renders, baked (Figma drops SVG filters)."""
    base = np.asarray(im.convert("RGB")).astype(float) / 255
    bl = np.asarray(im.convert("RGB").filter(ImageFilter.GaussianBlur(radius))).astype(float) / 255
    out = 1 - (1 - base) * (1 - bl * amount)
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype("uint8"))


def orb_lens(im, d, mag=1.3, focus=(0.5, 0.5)):
    """A round, slightly magnified window into a picture, for the inside of a glass_orb (alpha outside the circle)."""
    w, h = im.size
    cw = min(w, h) / mag
    fx, fy = focus[0] * w, focus[1] * h
    box = (max(0, fx - cw / 2), max(0, fy - cw / 2), min(w, fx + cw / 2), min(h, fy + cw / 2))
    crop = im.crop(box).resize((d, d), Image.LANCZOS).convert("RGBA")
    yy, xx = np.mgrid[0:d, 0:d]
    rr = np.sqrt((xx - d / 2) ** 2 + (yy - d / 2) ** 2) / (d / 2)
    src = np.asarray(crop).astype(float)
    k = np.clip(1 - rr, 0, 1) ** 0.5  # barrel: pull the edge in a little
    sx = (d / 2 + (xx - d / 2) * (0.82 + 0.18 * k)).astype(int).clip(0, d - 1)
    sy = (d / 2 + (yy - d / 2) * (0.82 + 0.18 * k)).astype(int).clip(0, d - 1)
    out = src[sy, sx]
    out[..., 3] = np.clip((1 - rr) * d / 2, 0, 1) * 255
    return Image.fromarray(out.astype("uint8"), "RGBA")


def frosted(im, box, blur=24, white=0.22, radius=36, tint=(255, 255, 255)):
    """Frosted / liquid glass card baked from the picture under it: crop box (x0,y0,x1,y1) of im (already at canvas
    size), blur, wash with white, round the corners. Place it at box with image(). Add the 1 px white edge as SVG."""
    x0, y0, x1, y1 = map(int, box)
    reg = im.crop((x0 - blur * 2, y0 - blur * 2, x1 + blur * 2, y1 + blur * 2)).filter(ImageFilter.GaussianBlur(blur))
    reg = reg.crop((blur * 2, blur * 2, blur * 2 + x1 - x0, blur * 2 + y1 - y0)).convert("RGB")
    a = np.asarray(reg).astype(float)
    a = a * (1 - white) + np.array(tint) * white
    out = Image.fromarray(a.astype("uint8")).convert("RGBA")
    m = Image.new("L", out.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, out.size[0] - 1, out.size[1] - 1], radius=radius, fill=255)
    out.putalpha(m)
    return out
