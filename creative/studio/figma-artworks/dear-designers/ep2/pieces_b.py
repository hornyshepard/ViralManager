"""Cases 6-10: invented brands in the style of Oceanic Airlines, Mendl's, Lumon, Territory Studio, AFC Richmond."""
import math
from kit import T, spaced, star, svg, width

W, H = 1080, 1350


# ------------------------------------------------------------------ 6  Lagoona Ferries (Oceanic: island dots, soft ring)
NAVY, LBLUE, MAG = "#2B2F7E", "#5BC0E8", "#B6338F"


def ring_mark(cx, cy, s):
    p = [f'<circle cx="{cx}" cy="{cy}" r="{150 * s:.1f}" fill="none" stroke="{NAVY}" stroke-width="{56 * s:.1f}"/>',
         f'<circle cx="{cx}" cy="{cy}" r="{88 * s:.1f}" fill="none" stroke="{LBLUE}" stroke-width="{28 * s:.1f}"/>',
         f'<circle cx="{cx}" cy="{cy}" r="{46 * s:.1f}" fill="{MAG}"/>']
    for k in range(17):  # hand-painted dots: radius and distance wobble a little
        a = 2 * math.pi * k / 17 - math.pi / 2
        d = (222 + 6 * math.sin(k * 2.3)) * s
        r = (17 + 3 * math.cos(k * 1.7)) * s
        p.append(f'<circle cx="{cx + d * math.cos(a):.1f}" cy="{cy + d * math.sin(a):.1f}" r="{r:.1f}" fill="{MAG}"/>')
    return "\n".join(p)


def c6():
    out = {}
    b = [ring_mark(540, 520, 1.25)]
    b.append(T(W / 2, 1000, "Lagoona", "AvenirNext-Heavy", 170, NAVY, anchor="middle")[0])
    b.append(spaced(W / 2, 1075, "FERRIES", "AvenirNext-DemiBold", 40, MAG, 34, anchor="middle"))
    b.append(T(W / 2, 1260, "Island hopping since 1979", "AvenirNext-Medium", 30, NAVY, anchor="middle")[0])
    out["a"] = svg(W, H, "\n".join(b), "#FFFFFF", "c6a")

    b = []
    x, y, w, h = 60, 200, 960, 440
    b.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="18" fill="#FFFFFF"/>')
    b.append(f'<rect x="{x}" y="{y}" width="{w}" height="84" rx="18" fill="{NAVY}"/>')
    b.append(f'<rect x="{x}" y="{y + 60}" width="{w}" height="24" fill="{NAVY}"/>')
    b.append(T(x + 40, y + 56, "Lagoona", "AvenirNext-Heavy", 44, "#FFFFFF")[0])
    b.append(T(x + w - 40, y + 54, "BOARDING PASS", "AvenirNext-DemiBold", 26, LBLUE, anchor="end")[0])
    stub = x + 700
    for k in range(18):
        b.append(f'<rect x="{stub}" y="{y + 100 + k * 18}" width="3" height="10" fill="#9AA3C8"/>')
    rows = [("PASSENGER", "MARGIT ELLERSTAM", 130), ("FROM", "PORT ELRA", 230), ("TO", "TAVI ISLAND", 230), ("DEPARTS", "06:40", 330), ("DECK", "B", 330), ("SEAT", "15F", 330)]
    cols = {"PASSENGER": 0, "FROM": 0, "TO": 330, "DEPARTS": 0, "DECK": 220, "SEAT": 400}
    for lab, val, dy in rows:
        cx = x + 40 + cols[lab]
        b.append(T(cx, y + dy, lab, "AvenirNext-DemiBold", 18, MAG)[0])
        b.append(T(cx, y + dy + 42, val, "Menlo-Bold", 34, NAVY)[0])
    b.append(ring_mark(stub + 130, y + 210, .32))
    for k in range(34):
        bw = 3 if k % 3 else 6
        b.append(f'<rect x="{stub + 40 + k * 6}" y="{y + 330}" width="{bw}" height="70" fill="{NAVY}"/>')
    # baggage sticker
    b.append(f'<circle cx="300" cy="960" r="200" fill="#FFFFFF"/>')
    b.append(ring_mark(300, 930, .45))
    b.append(spaced(300, 1100, "PRIORITY", "AvenirNext-Heavy", 34, NAVY, 8, anchor="middle"))
    s, _ = T(560, 900, "Even the ticket on screen for one frame carries the mark.", "AvenirNext-Medium", 34, NAVY, maxw=440, lh=1.3); b.append(s)
    out["b"] = svg(W, H, "\n".join(b), "#E6F2F8", "c6b")
    return out


# ------------------------------------------------------------------ 7  Konditorei Liebl (Mendl's: pink box, red filigree)
RED7, PINK7, BLUE7 = "#C4232F", "#EFA7B8", "#8CC3E0"


def liebl_label(cx, cy, s, ink):
    p = [T(cx, cy - 150 * s, "Konditorei", "SnellRoundhand-Black", 84 * s, ink, anchor="middle")[0],
         T(cx, cy + 40 * s, "LIEBL'S", "Didot-Bold", 190 * s, ink, anchor="middle")[0],
         f'<rect x="{cx - 300 * s:.1f}" y="{cy + 78 * s:.1f}" width="{600 * s:.1f}" height="{3 * s:.1f}" fill="{ink}"/>',
         T(cx, cy + 140 * s, "Lindenplatz · No. 9", "Didot-Italic", 44 * s, ink, anchor="middle")[0],
         spaced(cx, cy + 205 * s, "WEISSBAD", "Copperplate-Bold", 34 * s, ink, 14 * s, anchor="middle"),
         T(cx, cy - 260 * s, "k", "BodoniOrnamentsITCTT", 90 * s, ink, anchor="middle")[0]]
    return "\n".join(p)


def c7():
    out = {}
    b = [f'<rect x="70" y="70" width="{W - 140}" height="{H - 140}" rx="40" fill="none" stroke="{RED7}" stroke-width="4"/>',
         f'<rect x="92" y="92" width="{W - 184}" height="{H - 184}" rx="30" fill="none" stroke="{RED7}" stroke-width="1.5"/>',
         liebl_label(540, 640, 1.0, RED7),
         T(W / 2, 1120, "Prinzessin au Mokka", "SnellRoundhand-Black", 60, RED7, anchor="middle")[0],
         T(W / 2, 1180, "baked before dawn, wrapped by hand", "Didot-Italic", 32, RED7, anchor="middle")[0]]
    out["a"] = svg(W, H, "\n".join(b), "#FFF8F6", "c7a")

    b = []
    bx, by, bw, bh = 200, 330, 680, 680
    b.append(f'<rect x="{bx}" y="{by}" width="{bw}" height="{bh}" rx="6" fill="{PINK7}"/>')
    b.append(f'<rect x="{bx}" y="{by}" width="{bw}" height="90" rx="6" fill="#F4BCCA"/>')
    b.append(liebl_label(565, 730, .55, RED7))
    b.append(f'<rect x="{bx + 96}" y="{by}" width="40" height="{bh}" fill="{BLUE7}"/>')
    b.append(f'<rect x="{bx}" y="{by + 96}" width="{bw}" height="40" fill="{BLUE7}"/>')
    b.append(f'<ellipse cx="{bx + 116 - 70}" cy="{by + 116 - 40}" rx="74" ry="38" fill="{BLUE7}"/>')
    b.append(f'<ellipse cx="{bx + 116 + 70}" cy="{by + 116 - 40}" rx="74" ry="38" fill="{BLUE7}"/>')
    b.append(f'<circle cx="{bx + 116}" cy="{by + 116}" r="30" fill="#76AFCF"/>')
    b.append(T(W / 2, 1140, "Six pieces · keep cool · open with care", "Didot-Italic", 36, "#7A1E2A", anchor="middle")[0])
    out["b"] = svg(W, H, "\n".join(b), "#F7D9E0", "c7b")
    return out


# ------------------------------------------------------------------ 8  HOLTEC (Lumon: squared wide 70s grotesk, globe, screen O)
def holtec(x, base, h, col):
    s = h * .22
    p, cx = [], x
    def rect(a, b2, c, d): p.append(f'<rect x="{a:.1f}" y="{b2:.1f}" width="{c:.1f}" height="{d:.1f}" fill="{col}"/>')
    def gap(): return h * .2
    top = base - h
    w = h * 1.05
    # H
    rect(cx, top, s, h); rect(cx + w - s, top, s, h); rect(cx, top + h / 2 - s / 2, w, s); cx += w + gap()
    # O = a screen: rounded rect outline + a stand under the bottom edge inside
    wo = h * 1.35
    p.append(f'<rect x="{cx + s / 2:.1f}" y="{top + s / 2:.1f}" width="{wo - s:.1f}" height="{h - s:.1f}" rx="{h * .22:.1f}" fill="none" stroke="{col}" stroke-width="{s:.1f}"/>')
    p.append(f'<rect x="{cx + wo / 2 - h * .26:.1f}" y="{top + h / 2 - h * .13:.1f}" width="{h * .52:.1f}" height="{h * .26:.1f}" rx="{h * .06:.1f}" fill="{col}"/>'); cx += wo + gap()
    # L
    rect(cx, top, s, h); rect(cx, base - s, w * .85, s); cx += w * .85 + gap()
    # T
    rect(cx, top, w, s); rect(cx + w / 2 - s / 2, top, s, h); cx += w + gap()
    # E
    rect(cx, top, s, h); rect(cx, top, w * .85, s); rect(cx, top + h / 2 - s / 2, w * .75, s); rect(cx, base - s, w * .85, s); cx += w * .85 + gap()
    # C
    r = h * .22
    p.append(f'<path d="M{cx + w:.1f} {top + s / 2:.1f} H{cx + s / 2 + r:.1f} A{r:.1f} {r:.1f} 0 0 0 {cx + s / 2:.1f} {top + s / 2 + r:.1f} '
             f'V{base - s / 2 - r:.1f} A{r:.1f} {r:.1f} 0 0 0 {cx + s / 2 + r:.1f} {base - s / 2:.1f} H{cx + w:.1f}" fill="none" stroke="{col}" stroke-width="{s:.1f}"/>')
    cx += w
    return "\n".join(p), cx - x


def globe(cx, cy, rx, ry, col, sw):
    p = [f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="none" stroke="{col}" stroke-width="{sw}"/>',
         f'<ellipse cx="{cx}" cy="{cy}" rx="{rx * .55:.1f}" ry="{ry}" fill="none" stroke="{col}" stroke-width="{sw * .7:.1f}"/>',
         f'<line x1="{cx}" y1="{cy - ry}" x2="{cx}" y2="{cy + ry}" stroke="{col}" stroke-width="{sw * .7:.1f}"/>']
    for f in (-.62, .62):
        yy = cy + f * ry
        half = rx * math.sqrt(1 - f * f)
        p.append(f'<line x1="{cx - half:.1f}" y1="{yy:.1f}" x2="{cx + half:.1f}" y2="{yy:.1f}" stroke="{col}" stroke-width="{sw * .7:.1f}"/>')
    return "\n".join(p)


def wordmark8(cx, cy, h, col, ground, with_globe=True):
    _, ww = holtec(0, 0, h, col)
    p = []
    if with_globe:
        p.append(globe(cx, cy, ww * .64, h * 2.1, col, h * .09))
        p.append(f'<rect x="{cx - ww / 2 - h * .25:.1f}" y="{cy - h * .78:.1f}" width="{ww + h * .5:.1f}" height="{h * 1.56:.1f}" fill="{ground}"/>')
    m, _ = holtec(cx - ww / 2, cy + h / 2, h, col)
    p.append(m)
    return "\n".join(p)


def c8():
    TEAL, MINT, BEIGE, SCREEN = "#123E3B", "#BFE6D3", "#D8D2C0", "#0E2F2C"
    out = {}
    b = []
    b.append(f'<rect x="120" y="260" width="840" height="700" rx="60" fill="{BEIGE}"/>')
    b.append(f'<rect x="180" y="320" width="720" height="520" rx="48" fill="{SCREEN}"/>')
    b.append(wordmark8(540, 580, 70, MINT, SCREEN))
    b.append(f'<rect x="200" y="880" width="80" height="22" rx="6" fill="#8D8774"/>')
    b.append(f'<circle cx="860" cy="891" r="14" fill="#C9542F"/>')
    b.append(f'<rect x="380" y="960" width="320" height="70" fill="#BDB6A2"/>')
    b.append(f'<rect x="300" y="1030" width="480" height="30" rx="10" fill="#BDB6A2"/>')
    b.append(T(W / 2, 1190, "Welcome back. Your work is important to us.", "HelveticaNeue-Light", 34, MINT, anchor="middle")[0])
    out["a"] = svg(W, H, "\n".join(b), TEAL, "c8a")

    b = []
    b.append(f'<rect x="110" y="150" width="760" height="1020" rx="10" fill="#3FB7C1"/>')
    b.append(f'<rect x="210" y="240" width="760" height="980" fill="#FBFAF4"/>')
    b.append(wordmark8(590, 360, 34, "#123E3B", "#FBFAF4"))
    b.append(T(270, 520, "Department of Quiet Refinement", "HelveticaNeue-Medium", 32, "#123E3B")[0])
    b.append(T(270, 560, "Memo 0418 · Floor 4 · For the attention of all staff", "Menlo-Regular", 20, "#4E6B66")[0])
    s, y = T(270, 650, "Your contribution this quarter has been noted. It will be remembered in the appropriate manner, at the appropriate time, by the appropriate people.",
             "HelveticaNeue", 28, "#22302E", maxw=640, lh=1.45); b.append(s)
    s, y = T(270, y + 80, "Please return this folder to the shelf it came from. Do not open the drawer marked with a circle.",
             "HelveticaNeue", 28, "#22302E", maxw=640, lh=1.45); b.append(s)
    b.append(f'<circle cx="790" cy="1060" r="92" fill="none" stroke="#C4462F" stroke-width="5"/>')
    b.append(f'<circle cx="790" cy="1060" r="76" fill="none" stroke="#C4462F" stroke-width="2"/>')
    b.append(T(790, 1052, "APPROVED", "Menlo-Bold", 24, "#C4462F", anchor="middle")[0])
    b.append(T(790, 1086, "FLOOR 4", "Menlo-Regular", 20, "#C4462F", anchor="middle")[0])
    out["b"] = svg(W, H, "\n".join(b), "#E9E4D6", "c8b")
    return out


# ------------------------------------------------------------------ 9  Undercroft archive UI (Territory: thin lines, amber glow)
AMB, DIM, BG9 = "#E8A847", "#7A6038", "#0B0906"


def light(cx, cy, r, on=True):
    if not on:
        return f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r * .6:.1f}" fill="none" stroke="{DIM}" stroke-width="1.5"/>'
    return (f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r * 2.2:.1f}" fill="{AMB}" fill-opacity=".10"/>'
            f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r * 1.5:.1f}" fill="{AMB}" fill-opacity=".22"/>'
            f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="#FFD58A"/>')


def glyph(x, y, k):
    g = [f'<circle cx="{x}" cy="{y}" r="9" fill="none" stroke="{AMB}" stroke-width="1.5"/>']
    if k % 3 == 0: g.append(f'<line x1="{x}" y1="{y - 14}" x2="{x}" y2="{y + 14}" stroke="{AMB}" stroke-width="1.5"/>')
    if k % 3 == 1: g.append(f'<line x1="{x - 14}" y1="{y}" x2="{x + 14}" y2="{y}" stroke="{AMB}" stroke-width="1.5"/>')
    if k % 2 == 0: g.append(f'<circle cx="{x}" cy="{y}" r="3" fill="{AMB}"/>')
    return "".join(g)


def c9():
    out = {}
    b = []
    cx, cy, R = 540, 660, 300
    for rr, op in [(R + 60, .25), (R - 60, .35), (R - 120, .18)]:
        b.append(f'<circle cx="{cx}" cy="{cy}" r="{rr}" fill="none" stroke="{AMB}" stroke-opacity="{op}" stroke-width="1.2"/>')
    for k in range(72):
        a = 2 * math.pi * k / 72
        r1, r2 = R + 46, R + 46 + (14 if k % 6 == 0 else 6)
        b.append(f'<line x1="{cx + r1 * math.cos(a):.1f}" y1="{cy + r1 * math.sin(a):.1f}" x2="{cx + r2 * math.cos(a):.1f}" y2="{cy + r2 * math.sin(a):.1f}" stroke="{DIM}" stroke-width="1.2"/>')
    for k in range(36):
        a = 2 * math.pi * k / 36 - math.pi / 2
        b.append(light(cx + R * math.cos(a), cy + R * math.sin(a), 9, on=(k % 7 != 3)))
    b.append(spaced(cx, cy - 10, "THE LEDGER", "Menlo-Regular", 26, AMB, 8, anchor="middle"))
    b.append(T(cx, cy + 30, "listening for a voice query", "Menlo-Regular", 16, DIM, anchor="middle")[0])
    b.append(T(60, 90, "ARCHIVE NODE 07 / LEVEL -114", "Menlo-Regular", 18, DIM)[0])
    b.append(T(W - 60, 90, "SYNC 98.2%", "Menlo-Regular", 18, AMB, anchor="end")[0])
    b.append(f'<line x1="60" y1="110" x2="{W - 60}" y2="110" stroke="{DIM}" stroke-width="1"/>')
    b.append(f'<line x1="60" y1="1150" x2="{W - 60}" y2="1150" stroke="{DIM}" stroke-width="1"/>')
    for k in range(12):
        b.append(glyph(110 + k * 78, 1210, k))
    b.append(T(60, 1290, "RECORDS RECOVERED 41,206 · LAST ENTRY 0:14 AGO", "Menlo-Regular", 16, DIM)[0])
    out["a"] = svg(W, H, "\n".join(b), BG9, "c9a")

    b = []
    b.append(T(60, 90, "UNDERCROFT / LEDGER / RECORD 1137-B", "Menlo-Regular", 18, DIM)[0])
    b.append(f'<line x1="60" y1="110" x2="{W - 60}" y2="110" stroke="{DIM}" stroke-width="1"/>')
    for i in range(10):
        y = 180 + i * 66
        on = i == 3
        b.append(f'<rect x="60" y="{y - 30}" width="250" height="50" fill="{AMB}" fill-opacity="{.14 if on else 0}" stroke="{AMB if on else DIM}" stroke-width="1"/>')
        b.append(T(80, y + 2, f"1137-{chr(65 + i)}", "Menlo-Regular", 18, AMB if on else DIM)[0])
        b.append(light(280, y - 6, 4, on=(i % 3 != 1)))
    b.append(f'<rect x="350" y="150" width="420" height="600" fill="#E3CF9E"/>')
    b.append(f'<rect x="350" y="150" width="420" height="600" fill="none" stroke="{AMB}" stroke-width="1.5"/>')
    s, y = T(380, 210, "SEED INVENTORY, VAULT 3", "Courier Prime", 22, "#4A3A20"); b.append(s)
    lines = ["Barley, six-row ......... 412", "Rye, winter .............. 96", "Flax, blue ............... 33",
             "Lentil, black ........... 210", "Oat, naked ............... 58", "Pea, field .............. 144", "Buckwheat ................ 71"]
    for i, l in enumerate(lines):
        b.append(T(380, 280 + i * 44, l, "Courier Prime", 20, "#4A3A20")[0])
    b.append(T(380, 700, "checked by hand, lamp 2 failing", "Courier Prime", 18, "#7A5A30")[0])
    for r in range(10):
        for c in range(5):
            b.append(light(830 + c * 40, 180 + r * 58, 6, on=((r * 5 + c) % 4 != 0)))
    b.append(f'<line x1="60" y1="820" x2="{W - 60}" y2="820" stroke="{DIM}" stroke-width="1"/>')
    pts = " ".join(f"{60 + i * 32:.0f},{960 - 80 * abs(math.sin(i * .7)) - 30 * (i % 3):.0f}" for i in range(31))
    b.append(f'<polyline points="{pts}" fill="none" stroke="{AMB}" stroke-width="1.5"/>')
    for i in range(0, 31, 5):
        b.append(T(60 + i * 32, 1040, f"{-114 + i}", "Menlo-Regular", 14, DIM, anchor="middle")[0])
    s, _ = T(60, 1160, "Pause it and it reads as nonsense. Play it and it reads as a working machine.", "Menlo-Regular", 20, AMB, maxw=900, lh=1.4); b.append(s)
    out["b"] = svg(W, H, "\n".join(b), BG9, "c9b")
    return out


# ------------------------------------------------------------------ 10  A.F.C. Harwick (Richmond: crest, ribbon, halves kit)
NAV10, RED10, YEL10, BLU10 = "#23297A", "#D7262E", "#F4C531", "#2F4FA8"


def shield(cx, top, w, h, fill):
    l, r = cx - w / 2, cx + w / 2
    return (f'<path d="M{l:.1f} {top:.1f} Q{cx:.1f} {top + h * .06:.1f} {r:.1f} {top:.1f} L{r:.1f} {top + h * .55:.1f} '
            f'Q{r:.1f} {top + h * .85:.1f} {cx:.1f} {top + h:.1f} Q{l:.1f} {top + h * .85:.1f} {l:.1f} {top + h * .55:.1f} Z" fill="{fill}"/>')


def lighthouse(cx, base, h, col):
    w0, w1 = h * .26, h * .16
    p = [f'<polygon points="{cx - w0 / 2:.1f},{base:.1f} {cx + w0 / 2:.1f},{base:.1f} {cx + w1 / 2:.1f},{base - h * .7:.1f} {cx - w1 / 2:.1f},{base - h * .7:.1f}" fill="{col}"/>',
         f'<rect x="{cx - w1 * .8:.1f}" y="{base - h * .76:.1f}" width="{w1 * 1.6:.1f}" height="{h * .06:.1f}" fill="{col}"/>',
         f'<rect x="{cx - w1 * .45:.1f}" y="{base - h * .9:.1f}" width="{w1 * .9:.1f}" height="{h * .13:.1f}" fill="{col}"/>',
         f'<polygon points="{cx - w1 * .6:.1f},{base - h * .9:.1f} {cx + w1 * .6:.1f},{base - h * .9:.1f} {cx:.1f},{base - h:.1f}" fill="{col}"/>',
         f'<polygon points="{cx + w1 * .5:.1f},{base - h * .86:.1f} {cx + h * .55:.1f},{base - h * .98:.1f} {cx + h * .55:.1f},{base - h * .72:.1f}" fill="{col}" fill-opacity=".55"/>',
         f'<rect x="{cx - h * .4:.1f}" y="{base:.1f}" width="{h * .8:.1f}" height="{h * .04:.1f}" fill="{col}"/>']
    return "\n".join(p)


def crest(cx, top, s):
    w, h = 560 * s, 660 * s
    p = [shield(cx, top - 14 * s, w + 28 * s, h + 30 * s, RED10), shield(cx, top, w, h, NAV10),
         lighthouse(cx, top + h * .74, h * .58, "#FFFFFF"),
         T(cx - w * .32, top + h * .17, "18", "Didot-Bold", 64 * s, YEL10, anchor="middle")[0],
         T(cx + w * .32, top + h * .17, "91", "Didot-Bold", 64 * s, YEL10, anchor="middle")[0]]
    ry = top + h * .8
    rw, rh = w * 1.15, 92 * s
    p.append(f'<polygon points="{cx - rw / 2 - 60 * s:.1f},{ry + 20 * s:.1f} {cx - rw / 2 + 30 * s:.1f},{ry + 20 * s:.1f} {cx - rw / 2 + 30 * s:.1f},{ry + rh + 30 * s:.1f} {cx - rw / 2 - 60 * s:.1f},{ry + rh + 30 * s:.1f} {cx - rw / 2 - 25 * s:.1f},{ry + rh / 2 + 25 * s:.1f}" fill="#C99A1C"/>')
    p.append(f'<polygon points="{cx + rw / 2 + 60 * s:.1f},{ry + 20 * s:.1f} {cx + rw / 2 - 30 * s:.1f},{ry + 20 * s:.1f} {cx + rw / 2 - 30 * s:.1f},{ry + rh + 30 * s:.1f} {cx + rw / 2 + 60 * s:.1f},{ry + rh + 30 * s:.1f} {cx + rw / 2 + 25 * s:.1f},{ry + rh / 2 + 25 * s:.1f}" fill="#C99A1C"/>')
    p.append(f'<path d="M{cx - rw / 2:.1f} {ry:.1f} Q{cx:.1f} {ry + 40 * s:.1f} {cx + rw / 2:.1f} {ry:.1f} L{cx + rw / 2:.1f} {ry + rh:.1f} Q{cx:.1f} {ry + rh + 40 * s:.1f} {cx - rw / 2:.1f} {ry + rh:.1f} Z" fill="{YEL10}"/>')
    p.append(T(cx, ry + rh * .72 + 10 * s, "A.F.C. HARWICK", "BodoniSvtyTwoITCTT-Bold", 60 * s, NAV10, anchor="middle")[0])
    return "\n".join(p)


def c10():
    out = {}
    b = [crest(540, 260, 1.15)]
    b.append(T(W / 2, 1250, "Up the Keepers", "SnellRoundhand-Black", 56, NAV10, anchor="middle")[0])
    out["a"] = svg(W, H, "\n".join(b), "#FFFFFF", "c10a")

    b = []
    L = [(540, 285), (430, 230), (290, 262), (150, 380), (225, 520), (330, 465), (335, 1150), (540, 1150)]
    R = [(1080 - x, y) for x, y in L]
    b.append(f'<polygon points="{" ".join(f"{x},{y}" for x, y in L)}" fill="{RED10}"/>')
    b.append(f'<polygon points="{" ".join(f"{x},{y}" for x, y in R)}" fill="{BLU10}"/>')
    for i in range(7):
        for j in range(4):
            x = 360 + j * 50 + (25 if i % 2 else 0)
            y = 520 + i * 85
            b.append(star(x, y, 9, "#FFFFFF").replace('fill="#FFFFFF"', 'fill="#FFFFFF" fill-opacity=".18"'))
            b.append(star(1080 - x, y, 9, "#FFFFFF").replace('fill="#FFFFFF"', 'fill="#FFFFFF" fill-opacity=".18"'))
    b.append(f'<path d="M430 230 Q540 330 650 230 L630 226 Q540 300 450 226 Z" fill="{NAV10}"/>')
    b.append(f'<polygon points="150,380 225,520 236,512 162,374" fill="{YEL10}"/>')
    b.append(f'<polygon points="930,380 855,520 844,512 918,374" fill="{YEL10}"/>')
    b.append(crest(700, 400, .2))
    b.append(T(540, 760, "Pembroke", "SnellRoundhand-Black", 380 / (width("Pembroke", "SnellRoundhand-Black", 100) / 100), "#FFFFFF", anchor="middle")[0])
    b.append(T(540, 840, "& Daughters", "SnellRoundhand-Black", 340 / (width("& Daughters", "SnellRoundhand-Black", 100) / 100), "#FFFFFF", anchor="middle")[0])
    b.append(T(540, 905, "Private Bakery", "Didot", 34, "#FFFFFF", anchor="middle")[0])
    b.append(T(W / 2, 1260, "Home kit · season 1891/2026", "Didot-Italic", 34, NAV10, anchor="middle")[0])
    out["b"] = svg(W, H, "\n".join(b), "#F1F0EC", "c10b")
    return out


ALL = [c6, c7, c8, c9, c10]
