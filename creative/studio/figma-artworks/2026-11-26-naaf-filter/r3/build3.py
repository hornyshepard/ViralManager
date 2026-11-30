#!/usr/bin/env python3
"""Naaf round 3: impeccable's new-world method (7 candidates, a roll, a pick, the canon card), ui-ux-pro-max identity
rules (variations, mono, reversed, favicon), creative-diversity-audit targets (new angles, hooks, CTAs, objectives).
See ../filter3.md. Example data throughout.

  python3 creative/studio/figma-artworks/2026-11-26-naaf-filter/r3/build3.py
"""
import html, math, random, re, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import build as b  # noqa: E402  (round 2 helpers: fonts, text measuring, bike pictogram, grain)

SUP = Path("/System/Library/Fonts/Supplemental")
b.FONTS.update({
    "copper": (SUP / "Copperplate.ttc", 2, "Copperplate-Bold", None, "local('Copperplate-Bold')"),
    "rock": (SUP / "Rockwell.ttc", 2, "Rockwell-Bold", None, "local('Rockwell-Bold')"),
    "caslon": (SUP / "BigCaslon.ttf", None, "BigCaslon-Medium", None, "local('BigCaslon-Medium')"),
    "avh": (Path("/System/Library/Fonts/Avenir Next.ttc"), 8, "AvenirNext-Heavy", None, "local('AvenirNext-Heavy')"),
    "avm": (Path("/System/Library/Fonts/Avenir Next.ttc"), 5, "AvenirNext-Medium", None, "local('AvenirNext-Medium')"),
    "mono": (b.ROOT / "engine/public/fonts/SpaceMono-Regular.ttf", None, "Space Mono", None, None),
})
text, width = b.text, b.width
OUT = HERE / "out"
OUT.mkdir(exist_ok=True)


def svg(name, w, h, body):
    s = (f'<svg id="{name}" xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">\n'
         + "\n".join(body) + "\n</svg>\n")
    (OUT / f"{name}.svg").write_text(s)
    (OUT / f"{name}.html").write_text(f'<div style="line-height:0;width:{w}px">{s}</div>')


def rect(x, y, w, h, fill, rx=0, op=None, stroke=None, sw=0):
    o = f' opacity="{op}"' if op else ""
    st = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ""
    return f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}"{f" rx={chr(34)}{rx}{chr(34)}" if rx else ""} fill="{fill}"{o}{st}/>'


def circ(cx, cy, r, fill, op=None):
    return f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{fill}"{f" opacity={chr(34)}{op}{chr(34)}" if op else ""}/>'


# ================================================================== T · CLAIM TICKET (assigned by the roll)
CONCRETE, STOCK, T_INK, STAMP = "#B8BAB7", "#BFE0BE", "#1B1C1B", "#C8372B"


def ticket(x, y, w, h, stock, ink, no="023", t_in="08:12", t_out="08:31", stamp=STAMP, ground=CONCRETE, big=True):
    """A garage claim ticket: stub on the left, a perforation with two notches, the number, in/out stamps."""
    p = [rect(x, y, w, h, stock, rx=h * .03)]
    sx = x + w * .26  # perforation
    nr = h * .07
    p += [circ(sx, y, nr, ground), circ(sx, y + h, nr, ground)]
    for i in range(1, 15):
        p.append(circ(sx, y + nr + i * (h - 2 * nr) / 15, h * .012, ground))
    s = h / 400  # scale: designed at height 400
    p.append(text(x + w * .13, y + h * .2, "NAAF", "copper", round(34 * s), ink, anchor="middle")[0])
    p.append(text(x + w * .13, y + h * .6, no, "din", round(92 * s), ink, anchor="middle")[0])
    p.append(text(x + w * .13, y + h * .82, "keep", "mono", round(20 * s), ink, anchor="middle")[0])
    mx = sx + w * .06
    p.append(text(mx, y + h * .2, "NAAF · FIETSHERSTEL · OOST", "copper", round(24 * s), ink)[0])
    p.append(text(mx, y + h * .58, f"Nº {no}", "din", round(150 * s), ink)[0])
    p.append(text(mx, y + h * .76, f"IN  {t_in}", "mono", round(30 * s), stamp)[0])
    p.append(text(mx + w * .32, y + h * .76, f"KLAAR  {t_out}", "mono", round(30 * s), stamp)[0])
    p.append(text(mx, y + h * .9, "Show this half to collect your bike.", "mono", round(18 * s), ink)[0])
    return p


def t_mark(x, y, h, stock, ink, ground):
    """Small mark: a ticket stub with one notch pair and NAAF."""
    w = h * 2.3
    p = [rect(x, y, w, h, stock, rx=h * .06)]
    sx = x + w * .78
    p += [circ(sx, y, h * .16, ground), circ(sx, y + h, h * .16, ground)]
    for i in range(1, 6):
        p.append(circ(sx, y + h * .16 + i * h * .68 / 6, h * .03, ground))
    p.append(text(x + w * .39, y + h * .66, "NAAF", "copper", round(h * .46), ink, anchor="middle")[0])
    p.append(text(x + w * .89, y + h * .62, "23", "din", round(h * .36), ink, anchor="middle")[0])
    return p, w


def poster_t():
    body = [rect(0, 0, 1080, 1350, CONCRETE)]
    body += ticket(72, 140, 936, 500, STOCK, T_INK)
    t, yb = text(72, 850, "Hand in your bike. Keep the ticket. Collect it in about 20 minutes.", "din", 100, T_INK, maxw=930, lh=.98, tid="t-head")
    body.append(t)
    t, yb = text(72, yb + 74, "No booking. Six kiosks, 7:00 to 21:00. Take a ticket at any of them.", "mono", 26, T_INK, maxw=860, lh=1.4, tid="t-body")
    body.append(t)
    body.append(text(72, 1262, "Ticket times are example data.", "mono", 18, "#4A4B4A")[0])
    svg("T-poster", 1080, 1350, body)


def story_t():
    body = [rect(0, 0, 1080, 1920, CONCRETE)]
    for i, (no, op) in enumerate([("021", .35), ("022", .6)]):
        body += [f'<g opacity="{op}">'] + ticket(72, 260 + i * 300, 936, 260, STOCK, T_INK, no=no, t_in="07:" + str(40 + i * 9), t_out="08:0" + str(2 + i * 4)) + ["</g>"]
    body += ticket(72, 860, 936, 390, "#F3C94B", T_INK, no="023")
    t, yb = text(72, 1440, "Nº 023 is yours.", "din", 140, T_INK, tid="ts-head")
    body.append(t)
    body.append(text(72, yb + 90, "Walk in before 21:00. Six kiosks, no booking.", "mono", 30, T_INK, maxw=900, lh=1.4)[0])
    svg("T-story", 1080, 1920, body)


# ================================================================== P · PATCH KIT (my pick)
RUBBER, ORANGE, CHALK, GLUE = "#1C1C1C", "#E8692A", "#EEEDE7", "#8F9194"


def patch(cx, cy, w, h, lines, oval=False, size=26):
    """A puncture patch: black rubber, a feathered orange edge, chalk writing."""
    rx = h / 2 if oval else h * .18
    p = [f'<rect x="{cx - w / 2 - 9:.1f}" y="{cy - h / 2 - 9:.1f}" width="{w + 18:.1f}" height="{h + 18:.1f}" rx="{rx + 9:.1f}" fill="{ORANGE}"/>']
    r = random.Random(int(cx * 7 + cy))
    n = int((w + h) / 7)
    for i in range(n):  # feathering: short orange flecks just past the outline
        a = 2 * math.pi * i / n
        if oval:
            ex, ey = (w / 2 + 9) * math.cos(a), (h / 2 + 9) * math.sin(a)
        else:
            k = max(abs(math.cos(a)) / (w / 2 + 9), abs(math.sin(a)) / (h / 2 + 9))
            ex, ey = math.cos(a) / k, math.sin(a) / k
        p.append(circ(cx + ex + r.uniform(-3, 3), cy + ey + r.uniform(-3, 3), r.uniform(1.5, 3.5), ORANGE))
    p.append(f'<rect x="{cx - w / 2:.1f}" y="{cy - h / 2:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{rx:.1f}" fill="{RUBBER}"/>')
    y = cy - (len(lines) - 1) * size * .6 + size * .35
    for i, (s, key) in enumerate(lines):
        p.append(text(cx, y + i * size * 1.2, s, key, size, CHALK, anchor="middle")[0])
    return p


def poster_p():
    body = [rect(0, 0, 1080, 1350, "#2A2A29")] + [circ(*xy, GLUE, op=.25) for xy in
                                                  [(random.Random(i).uniform(10, 1070), random.Random(i * 3).uniform(10, 1340), random.Random(i * 5).uniform(1, 2.2)) for i in range(260)]]
    spots = [(250, 210, 330, 150, ["Haarlemmerweg", "glass"], False), (735, 175, 300, 120, ["Wibautstraat", "tram rail"], True),
             (830, 410, 270, 130, ["Vondelpark", "thorn"], False), (330, 470, 360, 120, ["Kinkerstraat", "pinch flat"], True),
             (640, 640, 250, 110, ["Damrak", "nail"], False)]
    for cx, cy, w, h, (st, why), oval in spots:
        body += patch(cx, cy, w, h, [(st, "rock"), (why, "mono")], oval=oval, size=28)
    t, yb = text(72, 900, "Every patch has a street name.", "rock", 96, CHALK, maxw=930, lh=1.02, tid="p-head")
    body.append(t)
    t, yb = text(72, yb + 72, "Tell us where yours happened. We fix it in about 20 minutes, no booking, at six kiosks.", "avm", 30, CHALK, maxw=860, lh=1.35, tid="p-body")
    body.append(t)
    body.append(text(72, 1262, "Streets and causes are example data.", "mono", 18, GLUE)[0])
    svg("P-poster", 1080, 1350, body)


def story_p():
    body = [rect(0, 0, 1080, 1920, "#2A2A29")]
    body += patch(540, 760, 820, 560, [("Kinkerstraat", "rock"), ("08:04 · glass", "mono")], oval=True, size=64)
    t, yb = text(96, 1290, "Yours is next.", "rock", 120, CHALK, tid="ps-head")
    body.append(t)
    body.append(text(96, yb + 96, "Walk in with the flat. Out in about 20 minutes, with your street on the patch.", "avm", 34, CHALK, maxw=880, lh=1.35)[0])
    svg("P-story", 1080, 1920, body)


# ================================================================== K · CANAL (third grounded direction)
BRICK, CANAL, MURK, WHITE_K = "#8E4630", "#1E3832", "#2D4E44", "#F1EFE8"


def flooded(x, y, s, size, col, water, frac=.55, anchor="start"):
    """A word with the waterline through it: the lower part sits under a translucent canal band."""
    t, _ = text(x, y, s, "caslon", size, col, anchor=anchor)
    w = width("caslon", s, size)
    x0 = x - (w / 2 if anchor == "middle" else 0)
    top = y - size * .68 * (1 - frac)
    ripples = [rect(x0 - size * .1 + i * size * .32, top - size * .02, size * .18, max(1, size * .018), "#F1EFE8", op=.7)
               for i in range(int((w + size * .2) / (size * .32)))]
    return [t, rect(x0 - size * .1, top, w + size * .2, size * .5, water, op=.82)] + ripples


def poster_k():
    body = [rect(0, 0, 1080, 610, BRICK), rect(0, 610, 1080, 740, CANAL)]
    for i in range(14):  # ripples on the waterline
        body.append(rect(60 + i * 72, 624 + (i % 3) * 14, 40, 3, WHITE_K, op=.35))
    t, yb = text(72, 170, "Amsterdam fishes about 12,000 bikes out of its canals every year.", "caslon", 72, WHITE_K, maxw=930, lh=1.08, tid="k-head")
    body.append(t)
    body += [f'<g opacity=".55">'] + b.bike(740, 1250, 330, "#6E8F84") + ["</g>"]
    t, yb = text(72, 760, "Yours only needs a new tube.", "caslon", 64, WHITE_K, maxw=900, tid="k-sub")
    body.append(t)
    body.append(text(72, yb + 66, "Fix it before you give up on it. Naaf, six walk-in kiosks, about 20 minutes.", "avm", 28, WHITE_K, maxw=880, lh=1.35)[0])
    body.append(text(72, 1290, "12,000: figure often quoted for Waternet; check before publishing.", "mono", 18, "#9DB3AB")[0])
    svg("K-poster", 1080, 1350, body)


def story_k():
    wl = 1010  # the waterline sits across the oldstyle figures, so half the number is still above water
    body = [rect(0, 0, 1080, wl, BRICK), rect(0, wl, 1080, 1920 - wl, CANAL)]
    t, yb = text(96, 520, "Every year, Amsterdam's canals give back about", "caslon", 72, WHITE_K, maxw=880, lh=1.1, tid="ks-top")
    body.append(t)
    body += flooded(96, 1080, "12,000", 300, WHITE_K, CANAL, frac=.66)
    t, yb = text(96, 1290, "bikes. Yours only needs a new tube.", "caslon", 64, WHITE_K, maxw=880, lh=1.1)
    body.append(t)
    body.append(text(96, yb + 120, "Bring it to us first.", "caslon", 96, WHITE_K, maxw=880, tid="ks-cta")[0])
    body.append(text(96, 1790, "Naaf · six kiosks · about 20 minutes · 12,000: check before publishing", "avm", 26, "#BFD0CA", maxw=900)[0])
    svg("K-story", 1080, 1920, body)


# ================================================================== CANON · the category standard, played straight
C_RED, C_BLUE, C_WHITE = "#D7262A", "#1E3A8A", "#FFFFFF"


def wrench(cx, cy, L, wdt, col, ground, flip=False):
    """A plain open-end spanner, horizontal, drawn from rects and circles."""
    d = -1 if flip else 1
    return [rect(cx - L / 2, cy - wdt / 2, L, wdt, col, rx=wdt / 2), circ(cx + d * L / 2, cy, wdt * 1.25, col),
            rect(cx + d * L / 2 - (wdt * .6 if d > 0 else -wdt * .2) - wdt * .2, cy - wdt * .35, wdt * 1.4, wdt * .7, ground)]


def poster_canon():
    body = [rect(0, 0, 1080, 1350, C_BLUE)]
    body.append(f'<circle cx="540" cy="430" r="250" fill="{C_WHITE}"/>')
    body.append(f'<circle cx="540" cy="430" r="220" fill="{C_RED}"/>')
    body.append(f'<circle cx="540" cy="430" r="150" fill="none" stroke="{C_WHITE}" stroke-width="18"/>')
    for k in range(12):
        a = 2 * math.pi * k / 12
        body.append(f'<line x1="{540 + 20 * math.cos(a):.1f}" y1="{430 + 20 * math.sin(a):.1f}" x2="{540 + 145 * math.cos(a):.1f}" y2="{430 + 145 * math.sin(a):.1f}" stroke="{C_WHITE}" stroke-width="6"/>')
    body.append(circ(540, 430, 26, C_WHITE))
    body.append(text(540, 830, "NAAF", "avh", 150, C_WHITE, anchor="middle")[0])
    body.append(text(540, 892, "BIKE REPAIR · AMSTERDAM", "avm", 34, C_WHITE, anchor="middle")[0])
    t, yb = text(540, 1040, "Fast bike repair. No appointment needed.", "avh", 64, C_WHITE, maxw=900, lh=1.1, anchor="middle")
    body.append(t)
    body.append(rect(300, yb + 50, 480, 96, C_RED, rx=48))
    body.append(text(540, yb + 112, "Find your nearest kiosk", "avh", 32, C_WHITE, anchor="middle")[0])
    svg("Z-canon-poster", 1080, 1350, body)


# ================================================================== identity sheets (ui-ux-pro-max CIP rules + BoardUI-style tokens)
def sheet(key, title, kicker_line, mark_fn, light, dark, ink_on_light, ink_on_dark, tokens, type_roles, motion, risk, icon_fn=None):
    W, H = 1600, 1040
    INK, MUTE = "#1C1A1B", "#6B6865"
    p = [rect(0, 0, W, H, "#FFFFFF")]
    p.append(text(64, 92, title, "helm", 44, INK, tid=f"{key}-sh-title")[0])
    p.append(text(64, 138, kicker_line, "hel", 22, MUTE, maxw=1460)[0])
    p.append(rect(64, 180, 900, 420, light, rx=16))
    p += mark_fn(130, 280, 240, light, ink_on_light)
    # variations: reversed, mono, favicon sizes
    p.append(rect(996, 180, 540, 200, dark, rx=16))
    p += mark_fn(1040, 236, 88, dark, ink_on_dark)
    p.append(rect(996, 400, 262, 200, "#FFFFFF", rx=16, stroke="#E2E0DC", sw=2))
    p += mark_fn(1024, 470, 52, "#FFFFFF", "#000000")
    p.append(rect(1274, 400, 262, 200, light, rx=16))
    icon_fn = icon_fn or mark_fn
    p += icon_fn(1300, 430, 96, light, ink_on_light)
    p += icon_fn(1420, 462, 32, light, ink_on_light)
    p += icon_fn(1470, 470, 16, light, ink_on_light)
    p.append(text(1290, 588, "icon only · 96 · 32 · 16 px", "hel", 16, MUTE)[0])
    p.append(text(1010, 588, "mono, one ink", "hel", 16, MUTE)[0])
    p.append(text(1010, 370, "reversed", "hel", 16, "#BBBBBB")[0])
    # tokens
    y = 660
    p.append(text(64, y, "Tokens", "helm", 24, INK)[0])
    for i, (name, hexv, role) in enumerate(tokens):
        x = 64 + (i % 3) * 300
        yy = y + 30 + (i // 3) * 92
        p.append(rect(x, yy, 56, 56, hexv, rx=8, stroke="#E2E0DC", sw=1))
        p.append(text(x + 70, yy + 22, name, "mono", 16, INK)[0])
        p.append(text(x + 70, yy + 46, f"{hexv} · {role}", "hel", 15, MUTE)[0])
    p.append(text(996, y, "Type", "helm", 24, INK)[0])
    yy = y + 44
    for role, desc in type_roles:
        t, yb = text(996, yy, f"{role}: {desc}", "hel", 18, INK, maxw=540, lh=1.3)
        p.append(t)
        yy = yb + 34
    t, yb = text(996, yy + 6, f"Motion: {motion}", "hel", 18, INK, maxw=540, lh=1.3)
    p.append(t)
    t, _ = text(996, yb + 40, f"Honest risk: {risk}", "hel", 18, "#8E2A2A", maxw=540, lh=1.3)
    p.append(t)
    svg(f"{key}-sheet", W, H, p)


def mark_t(x, y, h, ground, ink):
    ink = T_INK if ground == T_INK else ink
    m, _ = t_mark(x, y, h * .62, STOCK if ground != "#FFFFFF" else "#FFFFFF", ink, ground)
    if ground == "#FFFFFF":  # mono: outline ticket
        _, w = t_mark(0, 0, h * .62, "#fff", ink, ground)
        m = [rect(x, y, w, h * .62, "none", rx=h * .62 * .06, stroke=ink, sw=max(1, h * .03))] + m[1:]
    return m


def mark_p(x, y, h, ground, ink):
    w = h * 2.2
    return patch(x + w / 2, y + h * .3, w, h * .6, [("NAAF", "rock")], oval=True, size=max(8, round(h * .32)))


def mark_k(x, y, h, ground, ink):
    size = round(h * .62)
    water = CANAL if ground != CANAL else BRICK
    return flooded(x, y + h * .5, "NAAF", size, ink, water if ground != "#FFFFFF" else "#8A8A8A", frac=.5)


def icon_t(x, y, h, ground, ink):
    """Icon only: the stub with its notches and the number, no name."""
    w = h * .8
    p = [rect(x, y, w, h, STOCK, rx=h * .08), circ(x + w, y + h * .5, h * .14, ground)]
    p.append(text(x + w * .45, y + h * .68, "23", "din", round(h * .5), T_INK, anchor="middle")[0])
    return p


def icon_p(x, y, h, ground, ink):
    return patch(x + h / 2, y + h / 2, h * .8, h * .8, [("N", "rock")], oval=True, size=max(6, round(h * .42)))


def icon_k(x, y, h, ground, ink):
    return [rect(x, y, h, h, ground, rx=h * .12)] + flooded(x + h / 2, y + h * .8, "N", round(h * .9), WHITE_K, CANAL, frac=.5, anchor="middle")


def sheets():
    sheet("T", "T · Claim ticket (assigned by the roll)", "Seed 1774738316 from six candidates. Thesis: your broken bike checks in like a bike in a station garage; the ticket is the brand, the number is the proof.",
          mark_t, CONCRETE, T_INK, T_INK, "#BFE0BE",
          [("--naaf-concrete", CONCRETE, "ground"), ("--naaf-stock", STOCK, "ticket card"), ("--naaf-ink", T_INK, "print"),
           ("--naaf-stamp", STAMP, "in/out stamp only"), ("--naaf-stock-today", "#F3C94B", "your ticket"), ("--naaf-mute", "#4A4B4A", "notes")],
          [("Display", "Copperplate Bold, wide caps of paper tickets"), ("Numbers", "DIN Condensed, the ticket number"), ("Data", "Space Mono, the stamps and times")],
          "bencho rolling-counter on the ticket number; canvas-ui Peel tears the stub off when the bike is ready.",
          "Copperplate can read old-fashioned or legal; the ticket must stay a working object, not a costume.", icon_fn=icon_t)
    sheet("P", "P · Patch kit (my pick)", "Thesis: every repair is a patch, and every patch carries the street where the flat happened. Proof by the city's own map, not by a claim.",
          mark_p, "#2A2A29", CHALK, CHALK, CHALK,
          [("--naaf-rubber", RUBBER, "patch"), ("--naaf-tube", "#2A2A29", "ground"), ("--naaf-orange", ORANGE, "patch edge only"),
           ("--naaf-chalk", CHALK, "writing"), ("--naaf-glue", GLUE, "texture, notes")],
          [("Display", "Rockwell Bold, the slab of tool tins and patch kits"), ("Body", "Avenir Next Medium"), ("Data", "Space Mono, street and cause")],
          "canvas-ui Peel lifts the patch backing; one patch lands per repair, on a map of the six kiosks.",
          "Dark ground and orange can drift toward a hardware-store look if the street names are dropped.", icon_fn=icon_p)
    sheet("K", "K · Canal (third direction)", "Thesis: the city fishes bikes out of its canals; Naaf is the cheaper ending. A wry, newspaper voice, comparison by humour.",
          mark_k, BRICK, CANAL, WHITE_K, WHITE_K,
          [("--naaf-brick", BRICK, "street"), ("--naaf-canal", CANAL, "water"), ("--naaf-murk", MURK, "depth"),
           ("--naaf-paper", WHITE_K, "type"), ("--naaf-algae", "#9DB3AB", "notes")],
          [("Display", "Big Caslon, a city newspaper's voice"), ("Body", "Avenir Next Medium"), ("Data", "Space Mono, the fact check")],
          "canvas-ui Ripple on the waterline; the word sinks a little each time someone scrolls past.",
          "The joke depends on one public number; it must be checked, and humour about dumped bikes can read as blaming riders.", icon_fn=icon_k)


def preview(files):
    css = ""
    for key, (path, idx, fam, weight, src) in b.FONTS.items():
        s = src or f"url('{path.as_uri()}')"
        css += f"@font-face{{font-family:'{fam}';src:{s};{'font-weight:' + str(weight) + ';' if weight else ''}}}"
    chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    prev = HERE / "preview"
    prev.mkdir(exist_ok=True)
    for f in files:
        src = f.read_text()
        w, h = [float(v) for v in re.search(r'width="([\d.]+)" height="([\d.]+)"', src).groups()]
        page = prev / "_p.html"
        page.write_text(f"<!doctype html><style>{css}html,body{{margin:0}}svg{{display:block}}</style>{src}")
        subprocess.run([chrome, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
                        f"--force-device-scale-factor={min(1, 1100 / h)}", f"--window-size={int(w)},{int(h)}", "--virtual-time-budget=3000",
                        f"--screenshot={prev / (f.stem + '.png')}", page.as_uri()], capture_output=True, check=True)
    (prev / "_p.html").unlink(missing_ok=True)


if __name__ == "__main__":
    poster_t(); story_t(); poster_p(); story_p(); poster_k(); story_k(); poster_canon(); sheets()
    preview(sorted(OUT.glob("*.svg")))
    for f in sorted(OUT.glob("*.svg")):
        print(f.name, f"{f.stat().st_size // 1024} KB")
