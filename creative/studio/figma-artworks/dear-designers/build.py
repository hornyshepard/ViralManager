#!/usr/bin/env python3
"""Naaf: an invented brand built from the conclusions of one Dear Designers episode
("Toledo brand, Canva and the Geneva botanical garden", youtube.com/watch?v=SAMgFYbs5ws, 17 Mar 2026).

Writes one SVG per piece (live <text> in Instrument Sans, measured on the TTF so lines wrap before the edge) and one
HTML wrapper per piece for the DesignAgent html_to_design bridge, plus a local preview page with the font loaded.

  python3 creative/studio/figma-artworks/dear-designers/build.py
"""
import html, math
from pathlib import Path
from fontTools.ttLib import TTFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
OUT = HERE / "out"
OUT.mkdir(exist_ok=True)
FONT = ROOT / "engine/public/fonts/InstrumentSans-Bold.ttf"
FAM = "Instrument Sans"

# Colour comes from the content: frame paints of bikes the kiosks fix (example week). No black, no cream ground.
OXBLOOD, MOSS, COBALT, ORANGE, GREY, TEAL = "#7A2430", "#3E5B3F", "#2747A6", "#E2561B", "#6F7377", "#1F6E73"
WHITE, PAPER, INK, MUTED = "#FFFFFF", "#F4F3F0", "#1C1A1B", "#6B6865"

_t = TTFont(FONT)
_cmap, _hmtx, _upm = _t.getBestCmap(), _t["hmtx"], _t["head"].unitsPerEm


def width(s, size):
    return sum(_hmtx[_cmap.get(ord(c), _cmap[ord("n")])][0] for c in s) / _upm * size


def wrap(s, size, maxw):
    lines, cur = [], ""
    for w in s.split():
        t = (cur + " " + w).strip()
        if width(t, size) * 1.06 <= maxw or not cur:
            cur = t
        else:
            lines.append(cur); cur = w
    if cur:
        lines.append(cur)
    return lines


def text(x, y, s, size, fill, weight=700, maxw=None, lh=1.12, anchor="start", tid=None):
    lines = wrap(s, size, maxw) if maxw else [s]
    out = []
    for i, l in enumerate(lines):
        idattr = f' id="{tid}-{i}"' if tid else ""
        out.append(f'<text{idattr} x="{x:.1f}" y="{y + i * size * lh:.1f}" font-family="{FAM}" font-weight="{weight}" '
                   f'font-size="{size}" fill="{fill}" text-anchor="{anchor}">{html.escape(l)}</text>')
    return "\n".join(out), y + (len(lines) - 1) * size * lh


# ------------------------------------------------------------------ the mark
def wheel(cx, cy, r, sw, spokes, col):
    """The bowl of an 'a' as a wheel: tyre ring, `spokes` real spokes to a hub. One paint: all in `col`."""
    inner = r - sw / 2
    parts = [f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="none" stroke="{col}" stroke-width="{sw:.1f}"/>',
             f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{sw * .42:.1f}" fill="{col}"/>']
    hub = sw * .42
    for k in range(spokes):
        a = 2 * math.pi * k / spokes + (math.pi / spokes if spokes % 2 else 0)
        x1, y1 = cx + hub * math.cos(a), cy + hub * math.sin(a)
        x2, y2 = cx + inner * math.cos(a), cy + inner * math.sin(a)
        parts.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{col}" '
                     f'stroke-width="{max(1.2, sw * .09):.1f}" stroke-linecap="round"/>')
    return parts


def wordmark(x, base, xh, col, spokes=(36, 36)):
    """'naaf' drawn on a monoline skeleton: the two a's are the two wheels of a bike. Returns (svg, width)."""
    sw = xh * .2
    r = (xh - sw) / 2 + sw / 2 - sw / 2  # bowl radius to the stroke centre
    r = xh / 2 - sw / 2
    p = []
    top, mid = base - xh, base - xh / 2
    # n
    nx0, nx1 = x + sw / 2, x + sw / 2 + xh * .78
    rad = (nx1 - nx0) / 2
    p.append(f'<path d="M{nx0:.1f} {base:.1f} V{top - 0:.1f} M{nx0:.1f} {top + rad:.1f} A{rad:.1f} {rad:.1f} 0 0 1 {nx1:.1f} {top + rad:.1f} '
             f'V{base:.1f}" fill="none" stroke="{col}" stroke-width="{sw:.1f}" stroke-linecap="butt"/>')
    cur = nx1 + sw / 2 + xh * .16
    for s in spokes:  # a = wheel + fork (stem)
        cx = cur + r + sw / 2
        p += wheel(cx, mid, r, sw, s, col)
        stx = cx + r
        p.append(f'<path d="M{stx:.1f} {top:.1f} V{base:.1f}" stroke="{col}" stroke-width="{sw:.1f}"/>')
        cur = stx + sw / 2 + xh * .16
    # f
    fx = cur + sw / 2
    hook = xh * .34
    p.append(f'<path d="M{fx:.1f} {base:.1f} V{top - xh * .22:.1f} A{hook:.1f} {hook:.1f} 0 0 1 {fx + hook * 1.25:.1f} {top - xh * .52:.1f}" '
             f'fill="none" stroke="{col}" stroke-width="{sw:.1f}"/>')
    p.append(f'<path d="M{fx - xh * .2:.1f} {top + sw / 2:.1f} H{fx + xh * .36:.1f}" stroke="{col}" stroke-width="{sw:.1f}"/>')
    return "\n".join(p), fx + hook * 1.25 - x


def svg(w, h, body, bg, sid):
    return (f'<svg id="{sid}" xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
            f'<rect id="{sid}-ground" width="{w}" height="{h}" fill="{bg}"/>\n{body}\n</svg>')


pieces = {}

# ------------------------------------------------------------ 1 poster 4:5
W, H, M = 1080, 1350, 72
b = []
s, _ = text(M, M + 26, "NAAF · BIKE REPAIR KIOSKS · AMSTERDAM", 26, WHITE, tid="p-kicker"); b.append(s)
mk, mw = wordmark(0, 0, 100, WHITE)
scale = (W - 2 * M) / mw
xh = 100 * scale
m, mw = wordmark(M, 560, xh, WHITE)
b.append(m)
y = 900
s, y = text(M, y, "Flat tyre? Back on the road in 20 minutes.", 76, WHITE, maxw=W - 2 * M, lh=1.06, tid="p-head"); b.append(s)
s, _ = text(M, y + 70, "Walk in. No booking. Six kiosks, open 7:00 to 21:00.", 32, WHITE, maxw=W - 2 * M, tid="p-line"); b.append(s)
s, _ = text(M, H - M, "This poster is painted the frame we fixed most this week: oxblood (example)", 22, WHITE,
            maxw=W - 2 * M, tid="p-note"); b.append(s)
pieces["1-poster-4x5"] = (W, H, svg(W, H, "\n".join(b), OXBLOOD, "naaf-poster"))

# ------------------------------------------------------------ 2 system: six kiosks, one mark
W, H = 1080, 1350
b = []
s, _ = text(M, M + 40, "One mark, six kiosks", 56, INK, tid="s-title"); b.append(s)
s, _ = text(M, M + 96, "The letters never change. The spokes are today's repairs at that kiosk; the colour is the frame paint it saw most this week. Example data.",
            26, MUTED, maxw=W - 2 * M, lh=1.3, tid="s-line"); b.append(s)
kiosks = [("Oost", 23, MOSS, "moss green"), ("West", 36, OXBLOOD, "oxblood"), ("Noord", 12, COBALT, "cobalt"),
          ("Zuid", 28, TEAL, "canal teal"), ("Centrum", 31, ORANGE, "orange"), ("Nieuw-West", 9, GREY, "matte grey")]
gap, cols = 24, 2
tw = (W - 2 * M - gap) / cols
th = 300
y0 = 300
for i, (name, n, col, paint) in enumerate(kiosks):
    cx, cy = M + (i % cols) * (tw + gap), y0 + (i // cols) * (th + gap)
    b.append(f'<rect id="s-tile-{i}" x="{cx:.1f}" y="{cy:.1f}" width="{tw:.1f}" height="{th}" rx="16" fill="{col}"/>')
    mk, mw = wordmark(0, 0, 100, WHITE)
    xh = 100 * (tw - 64) / mw
    m, _ = wordmark(cx + 32, cy + 40 + xh * 1.55, xh, WHITE, spokes=(n, n))
    b.append(m)
    s, _ = text(cx + 32, cy + th - 56, name, 30, WHITE, tid=f"s-name-{i}"); b.append(s)
    s, _ = text(cx + 32, cy + th - 24, f"{n} repairs today · {paint}", 22, WHITE, tid=f"s-meta-{i}"); b.append(s)
pieces["2-system-six-kiosks"] = (W, H, svg(W, H, "\n".join(b), PAPER, "naaf-system"))

# ------------------------------------------------------------ 3 story 9:16 (text kept out of the top 220 and bottom 380)
W, H = 1080, 1920
b = []
r = 300
b += wheel(W / 2, 720, r, 64, 23, WHITE)
b.append(f'<path d="M{W / 2 + r:.1f} {720 - r - 32:.1f} V{720 + r + 32:.1f}" stroke="{WHITE}" stroke-width="64"/>')
s, _ = text(M, 260, "Naaf Oost, today", 34, WHITE, tid="st-kicker"); b.append(s)
s, y = text(M, 1180, "23 bikes fixed before lunch.", 88, WHITE, maxw=W - 2 * M, lh=1.04, tid="st-head"); b.append(s)
s, _ = text(M, y + 90, "Yours could be spoke 24. Walk in, 20 minutes, no booking.", 36, WHITE, maxw=W - 2 * M, lh=1.25, tid="st-line"); b.append(s)
s, _ = text(M, H - 420, "Linnaeusstraat kiosk · open till 21:00", 26, WHITE, tid="st-addr"); b.append(s)
pieces["3-story-9x16"] = (W, H, svg(W, H, "\n".join(b), MOSS, "naaf-story"))

# ------------------------------------------------------------ 4 the tag that hangs on every fixed bike
W, H = 600, 1000
b = []
b.append(f'<circle id="t-hole" cx="{W / 2}" cy="80" r="26" fill="{PAPER}"/>')
mk, mw = wordmark(0, 0, 100, WHITE)
xh = 100 * (W - 120) / mw
m, _ = wordmark(60, 200 + xh * 1.3, xh, WHITE, spokes=(36, 23))
b.append(m)
s, y = text(60, 470, "Fixed. You were spoke 23 of today.", 46, WHITE, maxw=W - 120, lh=1.08, tid="t-head"); b.append(s)
rows = [("Kiosk", "Oost"), ("Job", "Rear tube + brake pads"), ("Time", "17 min"), ("Mechanic", "Sem")]
yy = y + 110
for k, v in rows:
    b.append(f'<line x1="60" y1="{yy - 34:.1f}" x2="{W - 60}" y2="{yy - 34:.1f}" stroke="{WHITE}" stroke-opacity=".4" stroke-width="1.5"/>')
    s, _ = text(60, yy, k, 24, WHITE, tid=f"t-k-{k}"); b.append(s)
    s, _ = text(W - 60, yy, v, 24, WHITE, anchor="end", tid=f"t-v-{k}"); b.append(s)
    yy += 66
s, _ = text(60, H - 60, "Same wheel, same price, next time.", 24, WHITE, tid="t-foot"); b.append(s)
pieces["4-bike-tag"] = (W, H, svg(W, H, "\n".join(b), COBALT, "naaf-tag"))

# ------------------------------------------------------------ 0 what the episode taught (the board's left column)
W, H = 1080, 1920
b = []
s, _ = text(M, M + 30, "DEAR DESIGNERS · 17 MAR 2026 · 8 CASES", 24, MUTED, tid="c-kicker"); b.append(s)
s, y = text(M, M + 120, "What the episode taught, and where it shows in Naaf", 60, INK, maxw=W - 2 * M, lh=1.08, tid="c-title"); b.append(s)
rules = [
    ("Find the idea in the subject's own facts.", "Toledo's crystals, the griffin already on the museum roof, seven rays for seven players. Naaf means hub in Dutch, and the two a's of the word are already two wheels."),
    ("Simple, with an idea you can see at once.", "Paula Scher's A + H house: primitive enough to border on genius. Naaf's mark reads as a word and a bike in one look."),
    ("Avoid the borrowed metaphor.", "London Design Festival's 'connection' ribbons were readable but not new. The usual bike-shop pick is a wrench or a gear; Naaf has neither."),
    ("One constant, many variants.", "Philadelphia keeps one emblem and changes proportions and type; SVNS redraws its sun per city. Naaf keeps the letters and changes the spokes and the paint."),
    ("Let the content give the colour.", "Base built Geneva's palette from its photographs. Naaf paints each poster the frame colour its kiosks fixed most that week."),
    ("Prove it on real carriers.", "Philadelphia was convincing because the touchpoints were real, not mockups. Naaf's tag hangs on every fixed bike."),
    ("Check the name before the launch.", "PAMA read as 'fart' and was rolled back. 'Naaf' needs a Dutch speaker's check before anything ships."),
    ("Good design is not the result.", "Toledo lost its bid; the Philadelphia director was fired. Every Naaf piece carries one number to measure: walk-ins per kiosk."),
]
y += 110
for i, (h, d) in enumerate(rules):
    s, _ = text(M, y, f"{i + 1:02d}", 26, MUTED, tid=f"c-n-{i}"); b.append(s)
    s, y2 = text(M + 70, y, h, 32, INK, maxw=W - 2 * M - 70, lh=1.15, tid=f"c-h-{i}"); b.append(s)
    s, y3 = text(M + 70, y2 + 42, d, 24, MUTED, maxw=W - 2 * M - 70, lh=1.35, tid=f"c-d-{i}"); b.append(s)
    y = y3 + 74
H = int(y) + M - 40
pieces["0-conclusions"] = (W, H, svg(W, H, "\n".join(b), PAPER, "naaf-conclusions"))
print("conclusions end y", round(y))

# ------------------------------------------------------------ write
font_css = f"@font-face{{font-family:'{FAM}';font-weight:700;src:url('{FONT.as_uri()}')}}"
prev = [f"<!doctype html><meta charset=utf-8><style>{font_css}body{{background:#ddd;display:flex;gap:40px;align-items:flex-start;padding:40px}}</style>"]
for name, (w, h, s) in sorted(pieces.items()):
    (OUT / f"{name}.svg").write_text(s)
    (OUT / f"{name}.html").write_text(f'<div style="line-height:0;width:{w}px">{s}</div>')
    prev.append(f'<div style="line-height:0">{s}</div>')
(OUT / "preview.html").write_text("\n".join(prev))
print("wrote", len(pieces), "pieces to", OUT)
