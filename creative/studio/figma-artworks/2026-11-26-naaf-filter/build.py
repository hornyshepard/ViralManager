#!/usr/bin/env python3
"""Naaf, round 2: three options made through the brand design filter (see filter.md).

Writes out/<option>-poster.svg (1080x1350), out/<option>-tag.svg (600x1000), out/0-header.svg, one HTML wrapper per
SVG for the DesignAgent html_to_design bridge, and PNG previews rendered by headless Chrome with the same fonts.

  python3 creative/studio/figma-artworks/2026-11-26-naaf-filter/build.py
"""
import html, math, random, re, subprocess
from pathlib import Path
from fontTools.ttLib import TTFont, TTCollection

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
OUT = HERE / "out"
OUT.mkdir(exist_ok=True)
SUP = Path("/System/Library/Fonts/Supplemental")

# key: (file, ttc index, SVG font-family = PostScript name or family, weight, CSS src)
FONTS = {
    "din": (SUP / "DIN Condensed Bold.ttf", None, "DINCondensed-Bold", None, "local('DINCondensed-Bold')"),
    "futc": (SUP / "Futura.ttc", 4, "Futura-CondensedExtraBold", None, "local('Futura-CondensedExtraBold')"),
    "cour": (ROOT / "engine/public/fonts/CourierPrime-Bold.ttf", None, "Courier Prime", 700, None),
    "menlo": (Path("/System/Library/Fonts/Menlo.ttc"), 0, "Menlo-Regular", None, "local('Menlo-Regular')"),
    "menlob": (Path("/System/Library/Fonts/Menlo.ttc"), 1, "Menlo-Bold", None, "local('Menlo-Bold')"),
    "hel": (Path("/System/Library/Fonts/HelveticaNeue.ttc"), 0, "HelveticaNeue", None, "local('HelveticaNeue')"),
    "helm": (Path("/System/Library/Fonts/HelveticaNeue.ttc"), 10, "HelveticaNeue-Medium", None, "local('HelveticaNeue-Medium')"),
}
_M = {}


def _metrics(key):
    if key not in _M:
        path, idx = FONTS[key][0], FONTS[key][1]
        f = TTCollection(path).fonts[idx] if idx is not None else TTFont(path)
        _M[key] = (f.getBestCmap(), f["hmtx"], f["head"].unitsPerEm)
    return _M[key]


def width(key, s, size):
    cmap, hmtx, upm = _metrics(key)
    return sum(hmtx[cmap.get(ord(c), cmap[ord("n")])][0] for c in s) / upm * size


def wrap(key, s, size, maxw):
    """Wrap to maxw, then pull a lone last word down so no line ends with one word alone."""
    lines, cur = [], ""
    for w in s.split():
        t = (cur + " " + w).strip()
        if width(key, t, size) * 1.05 <= maxw or not cur:
            cur = t
        else:
            lines.append(cur); cur = w
    if cur:
        lines.append(cur)
    if len(lines) > 1 and len(lines[-1].split()) == 1:
        prev = lines[-2].split()
        moved = prev[-1] + " " + lines[-1]
        if len(prev) > 1 and width(key, moved, size) * 1.05 <= maxw:
            lines[-2], lines[-1] = " ".join(prev[:-1]), moved
    return lines


def text(x, y, s, key, size, fill, maxw=None, lh=1.1, anchor="start", tid=None, opacity=None):
    fam, weight = FONTS[key][2], FONTS[key][3]
    lines = wrap(key, s, size, maxw) if maxw else [s]
    out = []
    for i, l in enumerate(lines):
        a = [f'id="{tid}-{i}"' if tid else "", f'x="{x:.1f}"', f'y="{y + i * size * lh:.1f}"', f'font-family="{fam}"',
             f'font-weight="{weight}"' if weight else "", f'font-size="{size}"', f'fill="{fill}"',
             f'text-anchor="{anchor}"' if anchor != "start" else "", f'opacity="{opacity}"' if opacity else ""]
        out.append(f'<text {" ".join(p for p in a if p)}>{html.escape(l)}</text>')
    return "\n".join(out), y + (len(lines) - 1) * size * lh


def svg(name, w, h, body):
    s = (f'<svg id="{name}" xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">\n'
         + "\n".join(body) + "\n</svg>\n")
    (OUT / f"{name}.svg").write_text(s)
    (OUT / f"{name}.html").write_text(f'<div style="line-height:0;width:{w}px">{s}</div>')
    return s


# =========================================================== A. HUB (the name's meaning)
ALU, A_INK, OXBLOOD = "#D3D6D9", "#1E2124", "#7A2430"


def hub(x, y, h, ground, metal, paint, filled, word="NAAF", per=12, spokes=None):
    """A bike hub seen from the side: axle, two flanges with spoke holes, the word on the barrel.
    Holes filled with `paint` = bikes fixed today. Returns (svg parts, total width)."""
    fw, bh = h * .17, h * .44
    ts = bh * .86
    tw = width("din", word, ts)
    barrel = tw + bh * .7
    axle = h * .16
    W = axle * 2 + fw * 2 + barrel
    cy = y + h / 2
    p = [f'<rect x="{x:.1f}" y="{cy - h * .035:.1f}" width="{W:.1f}" height="{h * .07:.1f}" fill="{metal}"/>']
    for nx in (x, x + W - axle * .55):  # axle nuts
        p.append(f'<rect x="{nx:.1f}" y="{cy - h * .11:.1f}" width="{axle * .55:.1f}" height="{h * .22:.1f}" rx="{h * .02:.1f}" fill="{metal}"/>')
    fx = [x + axle, x + axle + fw + barrel]
    p.append(f'<rect x="{fx[0] + fw - 1:.1f}" y="{cy - bh / 2:.1f}" width="{barrel + 2:.1f}" height="{bh:.1f}" fill="{metal}"/>')
    t, _ = text(fx[0] + fw + barrel / 2, cy + ts * .36, word, "din", round(ts), ground, anchor="middle", tid="naaf-word")
    p.append(t)
    k = 0
    if spokes:  # laced holes only: a hole with a spoke is a bike fixed today. Drawn first, the flange covers the root.
        box, length, sw = spokes
        sp, j = [], 0
        for side, f in enumerate(fx):
            for i in range(per):
                if j < filled:
                    hx, hy = f + fw / 2, y + fw * .62 + i * (h - fw * 1.24) / (per - 1)
                    a = math.radians((180 if side == 0 else 0) + (i - (per - 1) / 2) * (9 if side == 0 else -9))
                    dx, dy = math.cos(a), math.sin(a)
                    ts = [length]
                    if box:
                        bx0, by0, bx1, by1 = box
                        for edge, d, o in ((bx0, dx, hx), (bx1, dx, hx), (by0, dy, hy), (by1, dy, hy)):
                            if abs(d) > 1e-6 and (edge - o) / d > 0:
                                ts.append((edge - o) / d)
                    t = min(ts)
                    sp.append(f'<line x1="{hx:.1f}" y1="{hy:.1f}" x2="{hx + dx * t:.1f}" y2="{hy + dy * t:.1f}" stroke="{metal}" stroke-width="{sw:.1f}"/>')
                j += 1
        p = sp + p
    for f in fx:
        p.append(f'<rect x="{f:.1f}" y="{y:.1f}" width="{fw:.1f}" height="{h:.1f}" rx="{fw / 2:.1f}" fill="{metal}"/>')
        for i in range(per):
            hy = y + fw * .62 + i * (h - fw * 1.24) / (per - 1)
            col = paint if k < filled else ground
            p.append(f'<circle cx="{f + fw / 2:.1f}" cy="{hy:.1f}" r="{fw * .2:.1f}" fill="{col}"/>')
            k += 1
    return p, W


def option_a():
    body = [f'<rect width="1080" height="1350" fill="{ALU}"/>']
    parts, W = hub(0, 0, 400, ALU, A_INK, OXBLOOD, 17)
    x0 = (1080 - W) / 2
    parts, W = hub(x0, 250, 400, ALU, A_INK, OXBLOOD, 17, spokes=((0, 0, 1080, 1350), 2000, 4))
    body += parts
    t, yb = text(72, 870, "Walk in flat. Ride out in 20 minutes.", "din", 112, A_INK, maxw=936, lh=.98, tid="a-head")
    body.append(t)
    t, yb = text(72, yb + 76, "Six kiosks across Amsterdam. No booking. Open 7:00 to 21:00.", "cour", 30, A_INK, maxw=820, lh=1.3, tid="a-body")
    body.append(t)
    t, _ = text(72, 1220, "Red holes: bikes fixed at Naaf Oost today, 17 so far. Example data.", "cour", 22, OXBLOOD, maxw=936, tid="a-note")
    body.append(t)
    svg("A-poster", 1080, 1350, body)

    tag = [f'<rect width="600" height="1000" rx="28" fill="{A_INK}"/>',
           f'<circle cx="300" cy="64" r="22" fill="#F4F3F0"/>']
    parts, W = hub(0, 0, 190, A_INK, ALU, OXBLOOD, 17)
    tag += hub((600 - W) / 2, 150, 190, A_INK, ALU, OXBLOOD, 17, spokes=(None, 110, 2.5))[0]
    t, yb = text(56, 450, "Fixed. You filled hole 17 today.", "din", 66, ALU, maxw=490, lh=1.0, tid="a-tag-head")
    tag.append(t)
    y = yb + 70
    for k, v in [("Kiosk", "Oost"), ("Job", "Rear tube + brake pads"), ("Time", "17 min"), ("Mechanic", "Sem")]:
        tag.append(f'<rect x="56" y="{y - 40:.0f}" width="488" height="2" fill="{ALU}" opacity=".35"/>')
        tag.append(text(56, y, k, "cour", 26, ALU)[0])
        tag.append(text(544, y, v, "cour", 26, ALU, anchor="end")[0])
        y += 66
    tag.append(text(56, 950, "Next flat: same hub, same price.", "cour", 24, ALU, tid="a-tag-foot")[0])
    svg("A-tag", 600, 1000, tag)


# =========================================================== B. UPSIDE DOWN (fietspad)
ASPH, ROADW, GR_D, GR_L = "#A5453A", "#F3F1EA", "#8C392F", "#B9594C"


def grain(w, h, n, seed):
    r = random.Random(seed)
    out = []
    for _ in range(n):
        col = GR_D if r.random() < .55 else GR_L
        out.append(f'<circle cx="{r.uniform(4, w - 4):.0f}" cy="{r.uniform(4, h - 4):.0f}" r="{r.uniform(.9, 2.4):.1f}" fill="{col}"/>')
    return out


def bike(cx, ground, s, col, upside=True):
    """The road-marking bicycle. Upright points (dx, dy) with dy up = negative; flipped it rests on saddle and bars."""
    pts = {"rh": (-.55, 0), "fh": (.55, 0), "bb": (-.05, 0), "sc": (-.17, -.45), "ht": (.33, -.48), "hb": (.37, -.38),
           "sp": (-.21, -.6), "s0": (-.31, -.62), "s1": (-.1, -.62), "bar0": (.3, -.62), "bar1": (.45, -.64)}
    top = -.64
    def Q(k):
        dx, dy = pts[k]
        if upside:  # flip: saddle/bars (dy=-.64) touch the ground line, wheels in the air
            return cx + dx * s, ground - (dy - top) * s
        return cx + dx * s, ground + dy * s - (.32 + .035) * s
    sw = s * .055
    r = s * .32
    p = []
    for k in ("rh", "fh"):
        x, y = Q(k)
        p.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="none" stroke="{col}" stroke-width="{sw:.1f}"/>')
    segs = [("rh", "bb"), ("rh", "sc"), ("bb", "sc"), ("sc", "ht"), ("bb", "hb"), ("ht", "hb"), ("hb", "fh"),
            ("sc", "sp"), ("s0", "s1"), ("ht", "bar0"), ("bar0", "bar1")]
    for a, b in segs:
        (x1, y1), (x2, y2) = Q(a), Q(b)
        wd = sw * (1.6 if (a, b) == ("s0", "s1") else 1)
        p.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{col}" stroke-width="{wd:.1f}" stroke-linecap="round"/>')
    return p


def option_b():
    body = [f'<rect width="1080" height="1350" fill="{ASPH}"/>'] + grain(1080, 1350, 900, 7)
    for y in range(-40, 1350, 170):  # dashed lane line, painted; cut at the poster's edges so the frame keeps its size
        y0, y1 = max(0, y), min(1350, y + 96)
        if y1 - y0 > 8:
            body.append(f'<rect x="1004" y="{y0}" width="20" height="{y1 - y0}" fill="{ROADW}" opacity=".92"/>')
    body += bike(500, 520, 440, ROADW)
    t, yb = text(72, 650, "Upside down for 20 minutes. Then home.", "futc", 104, ROADW, maxw=880, lh=.98, tid="b-head")
    body.append(t)
    t, yb = text(72, yb + 70, "Walk in with a flat. Six Naaf kiosks, no booking, 7:00 to 21:00.", "din", 40, ROADW, maxw=820, lh=1.15, tid="b-body")
    body.append(t)
    body.append(text(72, 1250, "NAAF", "futc", 230, ROADW, tid="b-road")[0])
    svg("B-poster", 1080, 1350, body)

    tag = [f'<rect width="600" height="1000" rx="28" fill="{ASPH}"/>'] + grain(600, 1000, 380, 11)
    tag.append(f'<circle cx="300" cy="64" r="22" fill="#F4F3F0"/>')
    tag += bike(300, 390, 250, ROADW, upside=False)
    t, yb = text(56, 490, "Back on its wheels.", "futc", 76, ROADW, maxw=490, lh=1.0, tid="b-tag-head")
    tag.append(t)
    y = yb + 74
    for k, v in [("Kiosk", "Oost"), ("Job", "Rear tube + brake pads"), ("Time", "17 min"), ("Mechanic", "Sem")]:
        tag.append(f'<rect x="56" y="{y - 42:.0f}" width="488" height="3" fill="{ROADW}" opacity=".5"/>')
        tag.append(text(56, y, k, "din", 34, ROADW)[0])
        tag.append(text(544, y, v, "din", 34, ROADW, anchor="end")[0])
        y += 68
    tag.append(text(56, 950, "Flipped and fixed at Naaf Oost.", "din", 32, ROADW, tid="b-tag-foot")[0])
    svg("B-tag", 600, 1000, tag)


# =========================================================== C. E-INK KIOSK BOARD (antialgorithm seed)
PAPER_E, E_INK, GHOST, MID = "#D2D3CF", "#262727", "#BFC0BB", "#8B8C88"
GLYPHS = {  # 5x7 dot matrix
    "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"], "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"], "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
    "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"], "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"], "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"], "N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"], "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"], "W": ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
    " ": ["00000"] * 7,
}


def matrix(x, y, s, cell, col, sw=.17):
    """Letters built from tyres: every lit dot of a 5x7 matrix is a small tyre ring."""
    p = []
    for i, ch in enumerate(s):
        for r, row in enumerate(GLYPHS[ch]):
            for c, on in enumerate(row):
                if on == "1":
                    cx, cy = x + (i * 6 + c) * cell + cell / 2, y + r * cell + cell / 2
                    p.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{cell * .36:.1f}" fill="none" stroke="{col}" stroke-width="{cell * sw:.1f}"/>')
    return p


def dither(x, y, w, h, cell, col):
    return [f'<rect x="{x + i * cell}" y="{y + j * cell}" width="{cell}" height="{cell}" fill="{col}"/>'
            for j in range(h // cell) for i in range(w // cell) if (i + j) % 2 == 0]


def option_c():
    body = [f'<rect width="1080" height="1350" fill="{PAPER_E}"/>']
    body.append(text(72, 96, "NAAF KIOSK BOARD", "menlob", 26, E_INK, tid="c-top")[0])
    body.append(text(1008, 96, "refreshed 10:42", "menlo", 26, E_INK, anchor="end")[0])
    body += matrix(144, 170, "NAAF", 34, "#C8C9C4", sw=.14)  # the previous screen, still ghosting
    body += dither(0, 470, 1080, 24, 8, MID)  # a partial-refresh band, the screen's own mark
    cell = 20
    for row, (now, before) in enumerate([("WEST 36", "WEST 35"), ("OOST 23", "OOST 22")]):
        y = 560 + row * 190
        body += matrix(144, y, before, cell, GHOST)
        body += matrix(144, y, now, cell, E_INK)
    t, yb = text(144, 1010, "Oost is behind. Bring it your flat.", "menlob", 52, E_INK, maxw=860, lh=1.15, tid="c-head")
    body.append(t)
    t, yb = text(144, yb + 58, "Six kiosks, walk in, about 20 minutes, 7:00 to 21:00.", "menlo", 26, E_INK, maxw=860, lh=1.35, tid="c-body")
    body.append(t)
    body.append(text(144, 1240, "Live repairs per kiosk today. Example data.", "menlo", 20, MID, tid="c-note")[0])
    svg("C-poster", 1080, 1350, body)

    tag = [f'<rect width="600" height="1000" rx="28" fill="{PAPER_E}"/>',
           f'<rect x="14" y="14" width="572" height="972" rx="18" fill="none" stroke="{E_INK}" stroke-width="4"/>',
           f'<circle cx="300" cy="64" r="22" fill="#F4F3F0"/>']
    tag += matrix(96, 150, "NAAF", 17, E_INK)
    tag.append(text(56, 404, "Front light, Lotte, 10:05.", "menlob", 40, "#C6C7C2", maxw=490, lh=1.15, tid="c-tag-ghost")[0])  # the last bike shows through
    t, yb = text(56, 404, "Fixed at Oost, 10:42.", "menlob", 40, E_INK, maxw=490, lh=1.15, tid="c-tag-head")
    tag.append(t)
    y = yb + 86
    for k, v in [("JOB", "rear tube + brake pads"), ("TIME", "17 min"), ("MECH", "Sem"), ("DAY", "bike 23 of today")]:
        tag.append(text(56, y, k, "menlob", 24, E_INK)[0])
        tag.append(text(544, y, v, "menlo", 24, E_INK, anchor="end")[0])
        y += 68
    tag += dither(14, 880, 572, 16, 8, MID)
    tag.append(text(56, 950, "This label is reused. Bring it back.", "menlo", 22, E_INK, tid="c-tag-foot")[0])
    svg("C-tag", 600, 1000, tag)


# =========================================================== header board
def header():
    W, H = 2560, 1000
    INK, MUTE, LINE = "#1C1A1B", "#6B6865", "#E2E0DC"
    b = [f'<rect width="{W}" height="{H}" fill="#FFFFFF"/>']
    b.append(text(80, 130, "Naaf, through the brand design filter", "helm", 64, INK, tid="h-title")[0])
    b.append(text(80, 190, "26 Nov 2026 · before: the first Naaf round (Dear Designers row) · after: three options below, each a poster and a repair tag · example data",
                  "hel", 26, MUTE, maxw=2240, tid="h-sub")[0])
    cols = [
        ("Before, what the checklist found", [
            "The default pick: a wheel made of letters, bold sans, red and blue. The usual bike-shop logo.",
            "Naaf means hub, and the name's meaning was not used.",
            "Instrument Sans in one weight everywhere; a small label above the mark.",
            "36 spokes read as a sunburst and turn into a dot at small size.",
            "Six identical cards; a word alone on the last line of the story.",
            "Kept: the data idea (count today's repairs) and the colour of the frame paint."]),
        ("A · Hub (safe)", [
            "The usual pick here is a wheel. This goes to the hub, because naaf means hub: everything turns around the kiosk.",
            "Filled spoke holes count today's repairs. DIN Condensed, from bike-part spec sheets.",
            "From the library: Fluttuo, let the name's meaning set the form."]),
        ("B · Upside down", [
            "The usual pick here is a bike riding forward. This one stands on its saddle, because that is how a Dutch flat gets fixed.",
            "The poster is paint on red cycle-path asphalt; the tag shows the bike upright again.",
            "From the library: Nuvion, flip a familiar picture."]),
        ("C · Kiosk board", [
            "The usual pick here is a logo on a sign. This is the kiosk's own e-ink board, because the count changes all day.",
            "Letters built from tyres, two kiosks as rivals, the last number ghosting through.",
            "From the antialgorithm seed: e-ink display, two rivals, stack."]),
    ]
    x = 80
    for i, (title, lines) in enumerate(cols):
        w = 620 if i == 0 else 500
        b.append(f'<rect x="{x}" y="260" width="{w}" height="3" fill="{INK if i else "#7A2430"}"/>')
        b.append(text(x, 320, title, "helm", 32, INK, tid=f"h-c{i}")[0])
        y = 380
        for l in lines:
            t, yb = text(x, y, l, "hel", 24, INK if i else "#3A3738", maxw=w - 20, lh=1.35)
            b.append(t)
            y = yb + 24 * 1.35 + 18
        x += w + 70
    b.append(text(80, 940, "Picks: a yes or no with a reason for each option goes to picks.json. Nothing here was paid for or downloaded.",
                  "hel", 24, MUTE, maxw=2240, tid="h-foot")[0])
    svg("0-header", W, H, b)


def preview():
    css = ""
    for key, (path, idx, fam, weight, src) in FONTS.items():
        s = src or f"url('{path.as_uri()}')"
        css += f"@font-face{{font-family:'{fam}';src:{s};{'font-weight:' + str(weight) + ';' if weight else ''}}}"
    chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    prev = HERE / "preview"
    prev.mkdir(exist_ok=True)
    for f in sorted(OUT.glob("*.svg")):
        src = f.read_text()
        w, h = [float(v) for v in re.search(r'width="([\d.]+)" height="([\d.]+)"', src).groups()]
        page = prev / "_p.html"
        page.write_text(f"<!doctype html><style>{css}html,body{{margin:0}}svg{{display:block}}</style>{src}")
        scale = min(1, 1200 / h)
        subprocess.run([chrome, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
                        f"--force-device-scale-factor={scale}", f"--window-size={int(w)},{int(h)}", "--virtual-time-budget=3000",
                        f"--screenshot={prev / (f.stem + '.png')}", page.as_uri()], capture_output=True, check=True)
    (prev / "_p.html").unlink(missing_ok=True)


if __name__ == "__main__":
    option_a(); option_b(); option_c(); header(); preview()
    for f in sorted(OUT.glob("*.svg")):
        print(f.name, f"{f.stat().st_size // 1024} KB")
