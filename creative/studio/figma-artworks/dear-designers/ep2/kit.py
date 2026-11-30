"""Shared helpers for episode 2 (Fictional Brands. Design in Cinema): fonts measured from their files, SVG text that
lands in Figma as live text (font-family = PostScript name for Mac fonts, family name for Google fonts), shapes."""
import html, math
from pathlib import Path
from fontTools.ttLib import TTFont, TTCollection

ROOT = Path(__file__).resolve().parents[5]
S, F, E = "/System/Library/Fonts/Supplemental/", "/System/Library/Fonts/", str(ROOT / "engine/public/fonts") + "/"
FONTS = {  # Figma name: (file, index in collection)
    "Rockwell-Bold": (S + "Rockwell.ttc", 2), "Rockwell-Regular": (S + "Rockwell.ttc", 0),
    "SnellRoundhand-Black": (S + "SnellRoundhand.ttc", 2), "SnellRoundhand-Bold": (S + "SnellRoundhand.ttc", 1),
    "Phosphate-Inline": (S + "Phosphate.ttc", 0), "Phosphate-Solid": (S + "Phosphate.ttc", 1),
    "AvenirNext-Heavy": (F + "Avenir Next.ttc", 8), "AvenirNext-DemiBold": (F + "Avenir Next.ttc", 2),
    "AvenirNext-Medium": (F + "Avenir Next.ttc", 5), "AvenirNext-Regular": (F + "Avenir Next.ttc", 7),
    "BodoniSvtyTwoITCTT-Bold": (S + "Bodoni 72.ttc", 2), "BodoniSvtyTwoITCTT-Book": (S + "Bodoni 72.ttc", 0),
    "BodoniSvtyTwoITCTT-BookIta": (S + "Bodoni 72.ttc", 1),
    "Didot-Bold": (S + "Didot.ttc", 2), "Didot": (S + "Didot.ttc", 0), "Didot-Italic": (S + "Didot.ttc", 1),
    "Menlo-Regular": (F + "Menlo.ttc", 0), "Menlo-Bold": (F + "Menlo.ttc", 1),
    "Calistoga": (E + "Calistoga-Regular.ttf", None), "Space Mono": (E + "SpaceMono-Regular.ttf", None),
    "Courier Prime": (E + "CourierPrime-Bold.ttf", None),
    "BodoniOrnamentsITCTT": (S + "Bodoni Ornaments.ttf", None), "DINCondensed-Bold": (S + "DIN Condensed Bold.ttf", None),
    "Copperplate-Bold": (S + "Copperplate.ttc", 2), "Copperplate": (S + "Copperplate.ttc", 0),
    "Futura-CondensedExtraBold": (S + "Futura.ttc", 4), "Futura-Bold": (S + "Futura.ttc", 2), "Futura-Medium": (S + "Futura.ttc", 0),
    "BigCaslon-Medium": (S + "BigCaslon.ttf", None), "Zapfino": (S + "Zapfino.ttf", None),
    "HelveticaNeue": (F + "HelveticaNeue.ttc", 0), "HelveticaNeue-Bold": (F + "HelveticaNeue.ttc", 1),
    "HelveticaNeue-Medium": (F + "HelveticaNeue.ttc", 10), "HelveticaNeue-Light": (F + "HelveticaNeue.ttc", 7),
    "HelveticaNeue-CondensedBold": (F + "HelveticaNeue.ttc", 4),
}
_cache = {}


def _font(name):
    if name not in _cache:
        p, i = FONTS[name]
        t = TTCollection(p).fonts[i] if i is not None else TTFont(p)
        cmap = t.getBestCmap()
        _cache[name] = (cmap, t["hmtx"], t["head"].unitsPerEm)
    return _cache[name]


def width(s, font, size):
    cmap, hmtx, upm = _font(font)
    return sum(hmtx[cmap.get(ord(c), cmap.get(32))][0] for c in s) / upm * size


def wrap(s, font, size, maxw):
    lines, cur = [], ""
    for w in s.split():
        t = (cur + " " + w).strip()
        if width(t, font, size) * 1.05 <= maxw or not cur:
            cur = t
        else:
            lines.append(cur); cur = w
    return lines + ([cur] if cur else [])


_n = [0]


def T(x, y, s, font, size, fill, maxw=None, lh=1.15, anchor="start", op=None):
    """Live text. Returns (svg, y of the last baseline)."""
    lines = wrap(s, font, size, maxw) if maxw else [s]
    out = []
    for i, l in enumerate(lines):
        _n[0] += 1
        o = f' fill-opacity="{op}"' if op is not None else ""
        out.append(f'<text id="t{_n[0]}" x="{x:.1f}" y="{y + i * size * lh:.1f}" font-family="{font}" font-size="{size}" '
                   f'fill="{fill}"{o} text-anchor="{anchor}">{html.escape(l)}</text>')
    return "\n".join(out), y + (len(lines) - 1) * size * lh


def spaced(x, y, s, font, size, fill, gap, anchor="start"):
    """Tracked caps, one text per letter (Figma drops SVG letter-spacing)."""
    ws = [width(c, font, size) for c in s]
    total = sum(ws) + gap * (len(s) - 1)
    cx = x - total / 2 if anchor == "middle" else (x - total if anchor == "end" else x)
    out = []
    for c, w in zip(s, ws):
        if c != " ":
            out.append(T(cx, y, c, font, size, fill)[0])
        cx += w + gap
    return "\n".join(out)


def star(cx, cy, r, fill, points=5, inner=.45, rot=-90):
    pts = []
    for k in range(points * 2):
        rr = r if k % 2 == 0 else r * inner
        a = math.radians(rot + k * 180 / points)
        pts.append(f"{cx + rr * math.cos(a):.1f},{cy + rr * math.sin(a):.1f}")
    return f'<polygon points="{" ".join(pts)}" fill="{fill}"/>'


def heart(cx, cy, s, fill):
    return (f'<path d="M{cx} {cy + s * .9} C{cx - s * 1.4} {cy} {cx - s * .9} {cy - s * .9} {cx} {cy - s * .3} '
            f'C{cx + s * .9} {cy - s * .9} {cx + s * 1.4} {cy} {cx} {cy + s * .9} Z" fill="{fill}"/>')


def svg(w, h, body, bg, sid, defs=""):
    return (f'<svg id="{sid}" xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
            f'{"<defs>" + defs + "</defs>" if defs else ""}<rect id="{sid}-ground" width="{w}" height="{h}" fill="{bg}"/>\n{body}\n</svg>')
