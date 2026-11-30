#!/usr/bin/env python3
"""Build the 4 test-brief boards (3 options each) as SVG pieces + one HTML board per brief.

Every text is an SVG <text> in its real font, so it lands in Figma as live, editable text (DesignAgent html_to_design).
Widths are measured with the font files in engine/public/fonts, so lines wrap before the edge.
Pictures are embedded as data URLs (relative <img> paths do not reach Figma).

  python3 creative/studio/figma-artworks/test-briefs/build.py          # writes out/*.svg and board-*.html
  python3 creative/studio/figma-artworks/test-briefs/build.py --check  # also runs antialgorithm check.py on each piece
"""
import base64, html, io, json, os, subprocess, sys
from pathlib import Path
from fontTools.ttLib import TTFont
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
FONTS = ROOT / "engine/public/fonts"
OUT = HERE / "out"
IMG = HERE / "img"

CREAM, INK, PINK, PAPER = "#FCF1D4", "#16100C", "#FF2F89", "#FFFFF6"
YEL, MINT, SKY, ORA, LIL = "#FFE22D", "#6ED274", "#4BC6FA", "#FF9A38", "#C2A3FA"
GREY = "#6B625C"

# ---------------------------------------------------------------- measuring
FONTFILES = {
    ("Lilita One", 400): "LilitaOne-Regular.ttf",
    ("Onest", 400): "Onest-Variable.ttf",
    ("Onest", 700): "Onest-Bold.ttf",
    ("TikTok Sans", 700): "TikTokSans-Bold.ttf",
    ("Instrument Sans", 700): "InstrumentSans-Bold.ttf",
    ("Courier Prime", 700): "CourierPrime-Bold.ttf",
    ("Space Mono", 400): "SpaceMono-Regular.ttf",
    ("Inter", 400): "Onest-Variable.ttf",   # proxy, +6%
    ("Inter", 700): "Onest-Bold.ttf",
}
_fonts = {}


def _font(fam, w):
    key = (fam, w) if (fam, w) in FONTFILES else (fam, 700 if (fam, 700) in FONTFILES else 400)
    if key not in _fonts:
        t = TTFont(FONTS / FONTFILES[key])
        _fonts[key] = (t.getBestCmap(), t["hmtx"], t["head"].unitsPerEm)
    return _fonts[key]


_shift = {}
FIGMA_LIFT = {"Anton"}


def figma_shift(fam, w):
    """Figma places imported SVG text by the font's Windows ascent, the importer by hhea ascent. Where they differ
    (Anton: 1.40 vs 1.18 em), text lands lower in Figma; this is the em amount to lift it."""
    key = (fam, w) if (fam, w) in FONTFILES else (fam, 700 if (fam, 700) in FONTFILES else 400)
    if key not in _shift:
        t = TTFont(FONTS / FONTFILES[key])
        _shift[key] = max(0, t["OS/2"].usWinAscent - t["hhea"].ascent) / t["head"].unitsPerEm
    return _shift[key]


def measure(s, fam, size, w=400):
    cmap, hmtx, upm = _font(fam, w)
    total = 0
    for ch in s:
        g = cmap.get(ord(ch))
        total += hmtx[g][0] if g else upm * 0.55
    # TikTok Sans has optical sizes; the file here is the 36pt cut, Figma picks a wider cut at small board sizes
    k = 1.06 if fam == "Inter" else (1.1 if fam == "TikTok Sans" and not FULL else 1.0)
    return total * size / upm * k


def wrap(s, fam, size, maxw, w=400):
    lines = []
    for para in s.split("\n"):
        cur = ""
        for word in para.split(" "):
            trial = (cur + " " + word).strip()
            if cur and measure(trial, fam, size, w) > maxw:
                lines.append(cur)
                cur = word
            else:
                cur = trial
        lines.append(cur)
    return lines


# ---------------------------------------------------------------- pieces
FULL = False  # True: pieces at their real size (1080 wide etc.), for check.py


class Piece:
    def __init__(self, name, W, H, k, bg=None):
        self.name, self.W, self.H, self.k = name, W, H, (1 if FULL and name != "label" else k)
        self.els, self.used, self.bg, self.rough = [], {}, bg, None

    def n(self, v):
        return f"{v * self.k:.2f}".rstrip("0").rstrip(".")

    def uid(self, base):
        base = "".join(c if c.isalnum() or c in " -" else " " for c in base).strip()[:40] or "Layer"
        base = " ".join(base.split())
        self.used[base] = self.used.get(base, 0) + 1
        return base if self.used[base] == 1 else f"{base} {self.used[base]}"

    def rect(self, x, y, w, h, fill, rx=0, id="Shape", stroke=None, sw=0, dash=None):
        a = f'<rect id="{self.uid(id)}" x="{self.n(x)}" y="{self.n(y)}" width="{self.n(w)}" height="{self.n(h)}"'
        if rx:
            a += f' rx="{self.n(rx)}"'
        a += f' fill="{fill or "none"}"'
        if stroke:
            a += f' stroke="{stroke}" stroke-width="{self.n(sw)}"'
            if dash:
                a += f' stroke-dasharray="{self.n(dash)} {self.n(dash)}"'
        self.els.append(a + "/>")

    def circle(self, cx, cy, r, fill, id="Circle"):
        self.els.append(f'<circle id="{self.uid(id)}" cx="{self.n(cx)}" cy="{self.n(cy)}" r="{self.n(r)}" fill="{fill}"/>')

    def half(self, x, cy, r, fill, side, id="Half plate"):
        # side "right": the right half of a circle centred on x (used at a slide's left edge), "left": the left half
        sweep = 1 if side == "right" else 0
        d = (f"M {self.n(x)} {self.n(cy - r)} A {self.n(r)} {self.n(r)} 0 0 {sweep} {self.n(x)} {self.n(cy + r)} Z")
        self.els.append(f'<path id="{self.uid(id)}" d="{d}" fill="{fill}"/>')

    def line(self, x1, y1, x2, y2, stroke, sw, dash=None, id="Line"):
        a = (f'<line id="{self.uid(id)}" x1="{self.n(x1)}" y1="{self.n(y1)}" x2="{self.n(x2)}" y2="{self.n(y2)}" '
             f'stroke="{stroke}" stroke-width="{self.n(sw)}"')
        if dash:
            a += f' stroke-dasharray="{self.n(dash)} {self.n(dash)}"'
        self.els.append(a + "/>")

    def poly(self, pts, fill, id="Shape"):
        d = " ".join(f"{self.n(x)},{self.n(y)}" for x, y in pts)
        self.els.append(f'<polygon id="{self.uid(id)}" points="{d}" fill="{fill}"/>')

    def text(self, t, x, y, fam, size, fill, w=400, id=None, anchor="start", italic=False):
        tw = measure(t, fam, size, w)
        if anchor == "middle":
            x -= tw / 2
        elif anchor == "end":
            x -= tw
        wt = (f' font-weight="{w}"' if w != 400 else "") + (' font-style="italic"' if italic else "")
        if not FULL and fam in FIGMA_LIFT:  # seen in Figma on 25 Nov; Onest, Courier, TikTok Sans land right
            y -= figma_shift(fam, w) * size
        self.els.append(f'<text id="{self.uid(id or t)}" x="{self.n(x)}" y="{self.n(y)}" font-family="{fam}"{wt} '
                        f'font-size="{self.n(size)}" fill="{fill}">{html.escape(t, quote=False)}</text>')
        return tw

    def block(self, t, x, y, fam, size, fill, maxw, lh=1.12, w=400, anchor="start", id=None, italic=False):
        """First baseline at y. Returns the baseline of the last line."""
        lines = wrap(t, fam, size, maxw, w)
        for i, ln in enumerate(lines):
            self.text(ln, x, y + i * size * lh, fam, size, fill, w, id=(id + f" {i+1}" if id else ln), anchor=anchor,
                      italic=italic)
        return y + (len(lines) - 1) * size * lh

    def pill(self, t, x, y, h, fam, size, fill, fg, w=700, padx=None, id="Button", anchor="start"):
        padx = padx if padx is not None else h * 0.55
        tw = measure(t, fam, size, w)
        bw = tw + 2 * padx
        if anchor == "end":
            x -= bw
        self.rect(x, y, bw, h, fill, rx=h / 2, id=id)
        self.text(t, x + padx, y + h / 2 + size * 0.36, fam, size, fg, w, id=id + " text")
        return bw

    def image(self, src, x, y, w, h, focus=(0.5, 0.5), id="Photo", crop=None):
        im = Image.open(IMG / src).convert("RGB")
        ar, iar = w / h, im.width / im.height
        if crop:
            im = im.crop(crop)
        elif iar > ar:  # too wide: crop sides
            cw = im.height * ar
            cx = min(max(focus[0] * im.width - cw / 2, 0), im.width - cw)
            im = im.crop((int(cx), 0, int(cx + cw), im.height))
        else:
            ch = im.width / ar
            cy = min(max(focus[1] * im.height - ch / 2, 0), im.height - ch)
            im = im.crop((0, int(cy), im.width, int(cy + ch)))
        tw = max(int(w * self.k * 2), 200)
        im = im.resize((tw, int(tw / ar)), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=82)
        b64 = base64.b64encode(buf.getvalue()).decode()
        self.els.append(f'<image id="{self.uid(id)}" href="data:image/jpeg;base64,{b64}" x="{self.n(x)}" y="{self.n(y)}" '
                        f'width="{self.n(w)}" height="{self.n(h)}" preserveAspectRatio="none"/>')

    @property
    def size(self):
        return round(self.W * self.k, 2), round(self.H * self.k, 2)

    def svg(self):
        w, h = self.size
        svg = (f'<svg width="{w}" height="{h}" xmlns="http://www.w3.org/2000/svg" '
               f'xmlns:xlink="http://www.w3.org/1999/xlink">'
               + (f'<rect id="Background" x="0" y="0" width="{w}" height="{h}" fill="{self.bg}"/>' if self.bg else "")
               + "".join(self.els) + "</svg>")
        return self.roughened(svg)

    def roughened(self, svg):
        """antialgorithm rough.py: hand-made wobble on shapes (text stays live)."""
        if not self.rough:
            return svg
        import tempfile
        d = Path(tempfile.mkdtemp())
        (d / "in.svg").write_text(svg)
        subprocess.run([sys.executable, str(ROOT / ".agents/skills/antialgorithm/scripts/rough.py"),
                        "--amount", str(self.rough), "--seed", "7", str(d / "in.svg"), str(d / "out.svg")], check=True)
        return (d / "out.svg").read_text()

    def save(self):
        OUT.mkdir(exist_ok=True)
        (OUT / f"{self.name}{'' if FULL else '-board'}.svg").write_text(self.svg())
        return self


def photo_bg(src):
    """Mean colour of the photo's top rows, so a ground above the photo meets it without a seam."""
    im = Image.open(IMG / src).convert("RGB")
    top = im.crop((0, 0, im.width, max(2, im.height // 60))).resize((1, 1), Image.BOX)
    r, g, b = top.getpixel((0, 0))
    return f"#{r:02X}{g:02X}{b:02X}"


# ================================================================ brief 1: feed ads 1080x1350
def ad_frank():
    p = Piece("1A-frank-on-yellow", 1080, 1350, 0.5, CREAM)
    p.image("frank-v1a.jpg", 0, 0, 1080, 860, focus=(0.5, 0.25), id="Photo Frank Mey v1a")
    p.pill("GROUP ORDER", 64, 56, 64, "Onest", 28, PAPER, INK, id="Sticker")
    p.text("Can't pick dinner?", 64, 975, "Lilita One", 96, INK, id="Headline 1")
    p.text("Let the group pick.", 64, 1075, "Lilita One", 96, PINK, id="Headline 2")
    p.text("Sign up, get €10.", 64, 1150, "Onest", 40, INK, id="Offer")
    p.pill("Get Feed Me", 64, 1196, 96, "Onest", 40, PINK, PAPER, id="CTA")
    p.text("Feed Me", 1016, 1262, "Lilita One", 52, INK, anchor="end", id="Name")
    return p.save()


def bubble(p, side, name, t, y, fill, fg, size=38, maxw=700, pad=28):
    lines = wrap(t, "Onest", size, maxw - 2 * pad)
    tw = max(measure(l, "Onest", size) for l in lines)
    nh = 40 if name else 0
    if name:
        tw = max(tw, measure(name, "Onest", 26, 700))
    w = tw + 2 * pad
    h = 2 * pad + nh + size * 1.02 + (len(lines) - 1) * size * 1.25
    x = 48 if side == "l" else p.W - 48 - w
    p.rect(x, y, w, h, fill, rx=34, id=f"Bubble {name or 'you'}")
    top = y + pad
    if name:
        p.text(name, x + pad, top + 24, "Onest", 26, GREY, 700, id=f"Name {name}")
        top += nh
    for i, ln in enumerate(lines):
        p.text(ln, x + pad, top + size * 0.82 + i * size * 1.25, "Onest", size, fg, id=f"Msg {ln}")
    return y + h + 18, x, w


def ad_chat():
    p = Piece("1B-group-chat", 1080, 1350, 0.5, PAPER)
    p.rect(0, 0, 1080, 150, "#FFFFFF", id="Chat header")
    p.circle(100, 75, 44, ORA, id="Group avatar")
    p.text("FD", 100, 89, "Onest", 34, INK, 700, anchor="middle", id="Avatar letters")
    p.text("Friday dinner (6)", 168, 66, "Onest", 40, INK, 700, id="Group name")
    p.text("Sanne, Daan, Ahmed, Lotte, Mila, You", 168, 110, "Onest", 28, GREY, id="Members")
    p.line(0, 150, 1080, 150, "#E6DFD3", 2, id="Header line")
    y = 180
    for name, msg in [("Sanne", "where are we ordering"), ("Daan", "idk, you pick"),
                      ("Ahmed", "anything but pizza")]:
        y, _, _ = bubble(p, "l", name, msg, y, "#F1ECE4", INK)
    y += 6
    tw =measure("38 more messages", "Onest", 26)
    p.rect(540 - tw / 2 - 24, y, tw + 48, 52, "#E9E2D6", rx=26, id="System pill")
    p.text("38 more messages", 540, y + 35, "Onest", 26, GREY, anchor="middle", id="System text")
    y += 52 + 24
    y, bx, bw = bubble(p, "r", None, "made a group order. everyone pick your own", y, PINK, PAPER)
    p.rect(bx, y - 6, bw, 104, "#FFFFFF", rx=24, id="Link card", stroke="#E6DFD3", sw=2)
    p.text("Feed Me · group order", bx + 28, y + 38, "Onest", 30, INK, 700, id="Link title")
    p.text("6 people · 1 order", bx + 28, y + 78, "Onest", 28, GREY, id="Link sub")
    p.rect(0, 1040, 1080, 310, CREAM, id="Bottom band")
    p.text("One order. Everyone picks.", 64, 1140, "Lilita One", 80, INK, id="Headline")
    p.text("Sign up, get €10.", 64, 1250, "Onest", 40, INK, id="Offer")
    p.pill("Get Feed Me", 1016, 1196, 84, "Onest", 36, PINK, PAPER, id="CTA", anchor="end")
    return p.save()


def ad_receipt():
    p = Piece("1C-receipt", 1080, 1350, 0.5, CREAM)
    p.text("6 people. 6 cravings.", 64, 140, "Lilita One", 92, INK, id="Headline 1")
    p.text("1 order.", 64, 240, "Lilita One", 92, PINK, id="Headline 2")
    x0, x1, top, bot = 190, 890, 300, 1120
    p.rect(x0, top, x1 - x0, bot - top, "#FFFFFF", id="Receipt paper")
    zig = [(x0, bot)]
    for i in range(28):
        zig += [(x0 + 25 * i + 12.5, bot + 18), (x0 + 25 * (i + 1), bot)]
    p.poly(zig, "#FFFFFF", id="Receipt edge")
    mono = "Courier Prime"
    p.text("FEED ME · GROUP ORDER", 540, 380, mono, 34, INK, 700, anchor="middle", id="Receipt title")
    p.text("FRI 19:42 · 6 PEOPLE", 540, 428, mono, 30, GREY, 700, anchor="middle", id="Receipt date")
    p.line(x0 + 40, 470, x1 - 40, 470, INK, 3, dash=10, id="Rule 1")
    rows = [("SANNE", "poke bowl"), ("DAAN", "pizza x2"), ("AHMED", "sushi"), ("LOTTE", "pad thai"),
            ("MILA", "burger"), ("YOU", "fries")]
    for i, (a, b) in enumerate(rows):
        yy = 530 + i * 56
        p.text(a, x0 + 40, yy, mono, 32, INK, 700, id=f"Row {a}")
        p.text(b, x1 - 40, yy, mono, 32, INK, 700, anchor="end", id=f"Dish {a}")
    p.line(x0 + 40, 880, x1 - 40, 880, INK, 3, dash=10, id="Rule 2")
    p.text("ARGUMENTS", x0 + 40, 945, mono, 34, INK, 700)
    p.text("0", x1 - 40, 945, mono, 34, INK, 700, anchor="end", id="Arguments value")
    p.text("ORDERS", x0 + 40, 1000, mono, 34, INK, 700)
    p.text("1", x1 - 40, 1000, mono, 34, PINK, 700, anchor="end", id="Orders value")
    p.text("THANK YOU, GROUP CHAT", 540, 1075, mono, 26, GREY, 700, anchor="middle", id="Receipt thanks")
    p.rect(64, 1196, 560, 96, None, rx=18, id="Voucher", stroke=INK, sw=3, dash=12)
    p.text("Sign up, get €10.", 96, 1258, "Onest", 38, INK, 700, id="Offer")
    p.pill("Get Feed Me", 1016, 1196, 96, "Onest", 36, PINK, PAPER, id="CTA", anchor="end")
    return p.save()


# ================================================================ brief 2: carousels 1080x1350 x4
CK = 0.26


def ig_box(p, lines, cx, y, size, fg="#000000", bg="#FFFFFF", fam="Instrument Sans"):
    """Instagram 'Classic' text with a background box per line, centred on cx. y = top of the first box."""
    bh = size * 1.32
    for i, ln in enumerate(lines):
        tw = measure(ln, fam, size, 700)
        p.rect(cx - tw / 2 - size * 0.35, y + i * bh, tw + size * 0.7, bh, bg, rx=size * 0.22, id=f"Box {ln}")
        # trailing no-break space: Figma sizes the text box to the importer's width, a hair short can wrap the last letter
        p.text(ln + "\u00a0", cx + measure("\u00a0", fam, size, 700) / 2, y + i * bh + size * 0.98, fam, size, fg,
               700, anchor="middle", id=ln)
    return y + len(lines) * bh


def car_list():
    bg = "#2B2421"
    s = []
    p = Piece("2A-1", 1080, 1350, CK, bg)
    ig_box(p, ["the people", "in every", "group order"], 540, 470, 96)
    p.text("swipe →", 1000, 1270, "Instrument Sans", 40, "#FFFFFF", 700, anchor="end")
    s.append(p.save())
    for i, (title, sub) in enumerate([("'idk, you pick'", "then says no to everything you pick"),
                                      ("'anything but pizza'", "orders pizza")], start=1):
        p = Piece(f"2A-{i+1}", 1080, 1350, CK, bg)
        p.text(f"{i}.", 540, 420, "Instrument Sans", 120, "#FFFFFF", 700, anchor="middle", id="Number")
        end = ig_box(p, [title], 540, 520, 84)
        p.block(sub, 540, end + 110, "Instrument Sans", 52, "#FFFFFF", 860, lh=1.2, w=700, anchor="middle")
        s.append(p.save())
    p = Piece("2A-4", 1080, 1350, CK, bg)
    end = ig_box(p, ["which one", "are you?"], 540, 430, 110)
    p.text("tag your group chat", 540, end + 120, "Instrument Sans", 56, "#FFFFFF", 700, anchor="middle")
    p.block("we just did a Feed Me group order: one order, everyone picks", 540, 1150, "Instrument Sans", 36,
            "#CFC6BF", 860, lh=1.25, w=700, anchor="middle")
    s.append(p.save())
    return s


def car_court():
    mono, s = "Courier Prime", []
    p = Piece("2B-1", 1080, 1350, CK, PAPER)
    p.text("CASE NO. 19:42", 90, 170, mono, 44, GREY, 700)
    p.line(90, 210, 990, 210, INK, 4)
    for i, t in enumerate(["THE GROUP", "CHAT", "v.", "DINNER"]):
        p.text(t, 90, 440 + i * 130, mono, 110 if t != "v." else 80, INK, 700)
    p.text("swipe for the evidence →", 990, 1250, mono, 38, INK, 700, anchor="end")
    s.append(p.save())
    for n, (tag, big, small) in enumerate([
        ("EXHIBIT A", "46 messages.\n0 decisions.", "Last message: 'ok whatever u want'"),
        ("EXHIBIT B", "\"I'm fine with anything.\"", "Was not fine with anything."),
    ], start=2):
        p = Piece(f"2B-{n}", 1080, 1350, CK, PAPER)
        p.text(tag, 90, 200, mono, 52, PINK, 700)
        p.line(90, 240, 990, 240, INK, 4)
        end = p.block(big, 90, 460, mono, 84, INK, 900, lh=1.2, w=700)
        p.block(small, 90, end + 160, mono, 44, GREY, 900, lh=1.3, w=700)
        s.append(p.save())
    p = Piece("2B-4", 1080, 1350, CK, PAPER)
    p.text("VERDICT", 90, 200, mono, 52, PINK, 700)
    p.line(90, 240, 990, 240, INK, 4)
    end = p.block("Blame it on Feed\u00a0Me.", 90, 450, mono, 92, INK, 900, lh=1.2, w=700)
    p.block("One group order. Everyone picks their own.", 90, end + 140, mono, 44, GREY, 900, lh=1.3, w=700)
    p.rect(560, 1060, 430, 130, None, rx=12, id="Stamp", stroke=PINK, sw=8)
    p.text("CASE CLOSED", 775, 1146, mono, 58, PINK, 700, anchor="middle", id="Stamp text")
    s.append(p.save())
    return s


def car_table():
    bg, wood, s = YEL, ORA, []
    words = ["6 friends.", "6 cravings.", "0 agreement.", "1 order."]
    plates = {540: "sushi", 1620: "poke", 2700: "burger", 3780: "1 order"}
    edges = [1080, 2160, 3240]
    for j in range(4):
        p = Piece(f"2C-{j+1}", 1080, 1350, CK, bg)
        p.rect(0, 760, 1080, 330, wood, id="Table")
        p.text(words[j], 90, 330, "TikTok Sans", 120, INK, 700, id="Line")
        for gx in edges:
            lx = gx - 1080 * j
            if lx == 0:
                p.half(0, 925, 150, "#FFFFFF", "right")
            elif lx == 1080:
                p.half(1080, 925, 150, "#FFFFFF", "left")
        for gx, label in plates.items():
            lx = gx - 1080 * j
            if 0 < lx < 1080:
                last = label == "1 order"
                p.circle(lx, 925, 150, PINK if last else "#FFFFFF", id="Plate")
                p.text(label, lx, 940, "TikTok Sans", 46, PAPER if last else INK, 700, anchor="middle", id="Dish")
        if j == 0:
            p.text("swipe →", 990, 1260, "TikTok Sans", 44, INK, 700, anchor="end")
        if j == 3:
            p.block("Feed Me group order: everyone picks their own.", 90, 1190, "TikTok Sans", 44, INK, 900, lh=1.2,
                    w=700)
        s.append(p.save())
    return s


# ================================================================ brief 3: landing 390 wide
def field_and_button(p, y, label="Join the waitlist"):
    p.rect(20, y, 350, 52, "#FFFFFF", rx=26, id="Email field", stroke=INK, sw=1.5)
    p.text("your@email.com", 42, y + 32, "Onest", 16, "#8A7F77", id="Email placeholder")
    p.rect(20, y + 64, 350, 52, PINK, rx=26, id="Button")
    p.text(label, 195, y + 96, "Onest", 17, PAPER, 700, anchor="middle", id="Button text")
    p.text("Coming soon. One email when it's ready.", 20, y + 146, "Onest", 14, GREY, id="Note")
    return y + 146


def nav(p, bg_pill=YEL):
    p.text("Feed Me", 20, 46, "Lilita One", 26, INK, id="Name")
    p.pill("Coming soon", 370, 24, 30, "Onest", 13, bg_pill, INK, id="Soon", anchor="end")


def land_classic():
    p = Piece("3A-classic", 390, 1240, 1, CREAM)
    nav(p)
    end = p.block("Group order. Everyone pays their own part.", 20, 128, "Lilita One", 44, INK, 350, lh=1.05)
    end = p.block("Each person pays for what they picked. The order goes out when everyone has paid. We're building "
                  "it now.", 20, end + 40, "Onest", 17, "#4A403A", 350, lh=1.4)
    end = field_and_button(p, end + 26)
    top = end + 36
    p.rect(65, top, 260, 430, INK, rx=38, id="Phone")
    p.rect(75, top + 10, 240, 410, PAPER, rx=30, id="Screen")
    p.text("Group order · 4 people", 93, top + 52, "Onest", 15, INK, 700, id="Screen title")
    rows = [("Sanne", "€12.50", "Paid", MINT), ("Daan", "€18.00", "Paid", MINT),
            ("Ahmed", "€14.20", "Waiting", YEL), ("You", "€11.90", "Paid", MINT)]
    for i, (nme, amt, st, col) in enumerate(rows):
        yy = top + 80 + i * 62
        p.rect(87, yy, 216, 52, "#FFFFFF", rx=12, id=f"Row {nme}")
        p.text(nme, 99, yy + 22, "Onest", 14, INK, 700, id=f"Who {nme}")
        p.text(amt, 99, yy + 41, "Onest", 13, GREY, id=f"Amount {nme}")
        p.pill(st, 293, yy + 14, 24, "Onest", 11, col, INK, id=f"Status {nme}", anchor="end")
    p.rect(93, top + 352, 204, 10, "#E6DFD3", rx=5, id="Progress track")
    p.rect(93, top + 352, 153, 10, PINK, rx=5, id="Progress")
    p.text("Sends when everyone has paid", 93, top + 388, "Onest", 12, GREY, id="Screen note")
    y = top + 430 + 56
    p.text("How it works", 20, y, "Lilita One", 28, INK)
    for i, t in enumerate(["Start a group order and share the link.", "Everyone picks and pays their own part.",
                           "The order goes out when the last one pays."]):
        yy = y + 34 + i * 52
        p.circle(36, yy + 12, 16, PINK, id=f"Step {i+1}")
        p.text(str(i + 1), 36, yy + 18, "Onest", 15, PAPER, 700, anchor="middle", id=f"Step number {i+1}")
        end = p.block(t, 64, yy + 18, "Onest", 15, INK, 300, lh=1.3)
    p.H = -(-int(end + 70) // 4) * 4
    p.text("Feed Me · Netherlands", 20, p.H - 24, "Onest", 14, GREY, id="Footer")
    return p.save()


def land_chat():
    p = Piece("3B-chat", 390, 1000, 1, PAPER)
    nav(p)
    end = p.block("Who still owes for the sushi?", 20, 126, "Lilita One", 42, INK, 350, lh=1.05)
    y = end + 34
    for nme, msg in [("Daan", "I paid last time"), ("Sanne", "still waiting for 3 of you"), ("Ahmed", "sent it!"),
                     ("Sanne", "you sent 'sent it'")]:
        tw = max(measure(msg, "Onest", 16), measure(nme, "Onest", 12, 700))
        h = 58
        p.rect(20, y, tw + 32, h, "#F1ECE4", rx=18, id=f"Bubble {nme}")
        p.text(nme, 36, y + 21, "Onest", 12, GREY, 700, id=f"Name {nme}")
        p.text(msg, 36, y + 44, "Onest", 16, INK, id=f"Msg {msg}")
        y += h + 10
    y += 6
    lines = wrap("Soon: everyone pays their own part before the order goes out.", "Onest", 16, 230)
    bw = max(measure(l, "Onest", 16) for l in lines) + 32
    bh = 42 + 22 * (len(lines) - 1) + 20
    p.rect(370 - bw, y, bw, bh, PINK, rx=18, id="Bubble Feed Me")
    p.text("Feed Me", 370 - bw + 16, y + 21, "Onest", 12, PAPER, 700, id="Name Feed Me")
    for i, ln in enumerate(lines):
        p.text(ln, 370 - bw + 16, y + 44 + i * 22, "Onest", 16, PAPER, id=f"Msg FM {i+1}")
    y += bh + 30
    p.pill("I'm in", 370, y, 36, "Onest", 15, YEL, INK, id="Reply chip", anchor="end")
    y += 60
    end = field_and_button(p, y)
    y = end + 56
    p.text("No more chasing.", 20, y, "Lilita One", 28, INK)
    end = p.block("No more even splits. Each person pays for what they picked, before the food leaves the kitchen.",
                  20, y + 34, "Onest", 16, "#4A403A", 350, lh=1.4)
    p.H = -(-int(end + 70) // 4) * 4
    p.text("Feed Me · Netherlands", 20, p.H - 24, "Onest", 14, GREY, id="Footer")
    return p.save()


def land_bill():
    p = Piece("3C-bill", 390, 1060, 1, CREAM)
    nav(p)
    p.text("Stop splitting", 20, 126, "Lilita One", 48, INK, id="Headline 1")
    p.text("evenly.", 20, 174, "Lilita One", 48, PINK, id="Headline 2")
    top = 210
    p.rect(20, top, 350, 300, "#FFFFFF", rx=16, id="Bill")
    mono = "Space Mono"
    rows = [("poke bowl", "12.50"), ("pizza x2", "18.00"), ("sushi", "14.20"), ("fries", "4.90")]
    for i, (a, b) in enumerate(rows):
        yy = top + 44 + i * 32
        p.text(a, 40, yy, mono, 15, INK, id=f"Item {a}")
        p.text(b, 350, yy, mono, 15, INK, anchor="end", id=f"Price {a}")
    p.line(40, top + 160, 350, top + 160, INK, 1.5, dash=5, id="Bill rule")
    p.text("TOTAL", 40, top + 190, mono, 15, INK)
    p.text("49.60", 350, top + 190, mono, 15, INK, anchor="end", id="Total value")
    w = p.text("÷ 4 = 12.40 each", 40, top + 226, mono, 15, INK, id="Even split")
    p.line(36, top + 221, 44 + w, top + 221, PINK, 3, id="Strike")
    p.text("each pays what they picked", 40, top + 266, "Onest", 16, PINK, 700, id="Fix line")
    end = p.block("Split pay for group orders is coming to Feed Me. Everyone pays for their own food, and the order "
                  "goes out when everyone has paid.", 20, top + 340, "Onest", 17, "#4A403A", 350, lh=1.4)
    end = field_and_button(p, end + 26)
    y = end + 56
    p.text("Fries person, this one's for you.", 20, y, "Lilita One", 24, INK)
    p.text("You ate €4.90. You paid €12.40.", 20, y + 32, "Onest", 16, "#4A403A", id="Fries line")
    p.H = -(-int(y + 102) // 4) * 4
    p.text("Feed Me · Netherlands", 20, p.H - 24, "Onest", 14, GREY, id="Footer")
    return p.save()


# ================================================================ brief 4: banners
SK, LK, MK = 0.2, 0.3, 1.0


def ban_tagline():
    a = Piece("4A-story", 1080, 1920, SK, CREAM)
    a.text("Stop", 80, 760, "Lilita One", 190, INK, id="Line 1")
    a.text("scrolling.", 80, 950, "Lilita One", 190, INK, id="Line 2")
    a.text("Just eat.", 80, 1140, "Lilita One", 190, PINK, id="Line 3")
    a.pill("Get Feed Me", 80, 1560, 140, "Onest", 60, PINK, PAPER, id="CTA")
    b = Piece("4A-link", 1200, 628, LK, CREAM)
    b.text("Stop scrolling.", 70, 240, "Lilita One", 120, INK, id="Line 1")
    b.text("Just eat.", 70, 370, "Lilita One", 120, PINK, id="Line 2")
    b.pill("Get Feed Me", 70, 450, 104, "Onest", 46, PINK, PAPER, id="CTA")
    c = Piece("4A-mpu", 300, 250, MK, CREAM)
    c.text("Stop scrolling.", 20, 78, "Lilita One", 40, INK, id="Line 1")
    c.text("Just eat.", 20, 122, "Lilita One", 40, PINK, id="Line 2")
    c.pill("Get Feed Me", 20, 168, 46, "Onest", 18, PINK, PAPER, id="CTA")
    return [a.save(), b.save(), c.save()]


def ban_frank():
    yb = photo_bg("frank-v1b.jpg")
    a = Piece("4B-story", 1080, 1920, SK, yb)
    a.image("frank-v1b-tall.jpg", 0, 0, 1080, 1920, id="Photo Frank Mey v1b (top extended)")
    a.block("Waiting for the group to decide.", 80, 230, "Lilita One", 150, INK, 920, lh=1.0)
    a.pill("Or don't. Feed Me.", 80, 1720, 120, "Onest", 52, INK, PAPER, id="CTA")
    b = Piece("4B-link", 1200, 628, LK, yb)
    b.image("frank-v1b.jpg", 694, 0, 506, 628, focus=(0.5, 0.5), id="Photo Frank Mey v1b")
    end = b.block("Waiting for the group to decide?", 70, 150, "Lilita One", 76, INK, 590, lh=1.02)
    b.pill("Or don't. Feed Me.", 70, 460, 96, "Onest", 38, INK, PAPER, id="CTA")
    c = Piece("4B-mpu", 300, 250, MK, yb)
    c.image("frank-v1b.jpg", 150, 0, 150, 250, focus=(0.5, 0.5), id="Photo Frank Mey v1b")
    c.block("Waiting for the group?", 16, 52, "Lilita One", 27, INK, 132, lh=1.02)
    c.pill("Feed Me", 16, 190, 40, "Onest", 16, INK, PAPER, id="CTA")
    return [a.save(), b.save(), c.save()]


def ban_loading():
    track = "#3A302A"
    a = Piece("4C-story", 1080, 1920, SK, INK)
    a.text("Deciding what to eat…", 80, 700, "Onest", 72, PAPER, 700, id="Status")
    a.rect(80, 760, 920, 64, track, rx=32, id="Bar track")
    a.rect(80, 760, 920 * 0.99, 64, PINK, rx=32, id="Bar")
    a.text("99%", 1000, 910, "Space Mono", 60, PAPER, anchor="end", id="Percent")
    a.text("Skip to 100%.", 80, 1330, "Lilita One", 140, PAPER, id="Headline")
    a.block("One Feed Me group order. Everyone picks.", 80, 1440, "Onest", 52, "#D9CFC6", 920, lh=1.3)
    a.pill("Get Feed Me", 80, 1640, 140, "Onest", 60, PINK, PAPER, id="CTA")
    b = Piece("4C-link", 1200, 628, LK, INK)
    b.text("Deciding what to eat…", 70, 130, "Onest", 54, PAPER, 700, id="Status")
    b.rect(70, 170, 820, 48, track, rx=24, id="Bar track")
    b.rect(70, 170, 820 * 0.99, 48, PINK, rx=24, id="Bar")
    b.text("99%", 1130, 210, "Space Mono", 52, PAPER, anchor="end", id="Percent")
    b.text("Skip to 100%.", 70, 410, "Lilita One", 120, PAPER, id="Headline")
    b.pill("Get Feed Me", 70, 470, 100, "Onest", 44, PINK, PAPER, id="CTA")
    c = Piece("4C-mpu", 300, 250, MK, INK)
    c.text("Deciding what to eat…", 18, 44, "Onest", 19, PAPER, 700, id="Status")
    c.rect(18, 58, 220, 18, track, rx=9, id="Bar track")
    c.rect(18, 58, 220 * 0.99, 18, PINK, rx=9, id="Bar")
    c.text("99%", 284, 74, "Space Mono", 16, PAPER, anchor="end", id="Percent")
    c.text("Skip to 100%.", 18, 148, "Lilita One", 40, PAPER, id="Headline")
    c.pill("Get Feed Me", 18, 180, 46, "Onest", 18, PINK, PAPER, id="CTA")
    return [a.save(), b.save(), c.save()]


# ================================================================ boards
BRIEFS = [
    dict(no=1, kind="Ad creatives", sentence=(
        "A 4:5 feed ad that gets downloads from people in the Netherlands who order with friends. Picture first, then "
        "a short headline. Airy, brand colours and fonts, playful. Hook: the group arguing about where to order. "
        "Offer: €10 when you sign up. Name only, no face."),
        options=[
            ("A · safe · Frank on yellow", ad_frank,
             "The usual pick here is a food close-up with a price badge. This goes to Frank on the brand yellow "
             "because Frank is the face of the top-of-funnel account (Frank May (Real)), and yellow is a book accent."),
            ("B · The group chat", ad_chat,
             "The usual pick here is a polished food photo. This goes to the group chat itself because posts about "
             "ordering with friends got 23 of the 48 shares in the 74-post count (9 Nov)."),
            ("C · The receipt", ad_receipt,
             "The usual pick here is a mood line like 'dinner, sorted'. This goes to a receipt that lists who ate "
             "what because the magazine study (11 Nov) showed ads in tight times selling specifics, not mood."),
        ],
        rec="Recommended: B. It puts the hook, the argument, on screen in one glance, and group posts are the ones "
            "people shared. Run A as the control."),
    dict(no=2, kind="Instagram carousel", sentence=(
        "An organic 4-slide Instagram carousel that people send to their group chat. Funny, native Instagram text, not "
        "brand fonts. The cover names the reader. Feed Me only on the last slide, name only."),
        options=[
            ("A · safe · Which one are you?", car_list,
             "The usual pick here is a 'types of people' list, and this is it, labelled safe. It ends on 'which one "
             "are you?' because all 74 posts got 0 comments."),
            ("B · The court record", car_court,
             "The usual pick here is a meme template. This goes to a court record because 'Blame it on Feed Me' is "
             "the campaign line on the table (9 Nov), and a trial is where blame lives."),
            ("C · The long table", car_table,
             "The usual pick here is four slides with a title each. This goes to one table that runs across all four, "
             "so every swipe seats more friends: the group story is told by the swipe itself."),
        ],
        rec="Recommended: B. Each slide is a line people can quote back in the group chat, and it tries the campaign "
            "line before any money goes in."),
    dict(no=3, kind="Landing page (fake-door)", sentence=(
        "A short mobile page that tests interest in split pay for group orders before it is built. One action: join "
        "the waitlist. It says plainly that the feature is coming. Airy, brand colours and fonts, plain words."),
        options=[
            ("A · safe · Headline, phone, steps", land_classic,
             "The usual pick here is headline, phone, three steps, and this is it, labelled safe. The phone shows "
             "'Ahmed: waiting' because that is the moment the feature fixes."),
            ("B · The page is the chat", land_chat,
             "The usual pick here is a hero headline. This page is the money talk after a group order, as a chat, "
             "because that is where the feature lives, and group content is what got shared."),
            ("C · The bill", land_bill,
             "The usual pick here is a photo of friends eating. This goes to the bill because in the Netherlands "
             "dinner is settled with payment requests, and an even split is unfair to the fries person."),
        ],
        rec="Recommended: C. One idea, a sum anyone can check, one action. A as the control. All three say 'coming "
            "soon': this is a waitlist test, the feature is not built."),
    dict(no=4, kind="Banners", sentence=(
        "One message in three sizes (story 9:16, link 1.91:1, web 300×250) for stories and web display: Feed Me ends "
        "the 'what do we eat' argument. Few words, big type, brand colours. Name only."),
        options=[
            ("A · safe · The tagline", ban_tagline,
             "The usual pick here is the tagline on the brand colour, and this is it, labelled safe."),
            ("B · Frank, waiting", ban_frank,
             "The usual pick here is a food photo. This goes to Frank waiting because the waiting is what Feed Me "
             "ends, and Frank is the face of the top-of-funnel account."),
            ("C · Stuck at 99%", ban_loading,
             "The usual pick here is 'Order now'. This goes to a loading bar stuck at 99% because a banner gets under "
             "a second: the bar reads without words, and 99% is the group chat just before anyone decides."),
        ],
        rec="Recommended: C for web display, B for stories, A as the control in both."),
]

COLW, GAP = 600, 50
# check.py flags these on purpose: the pink strike-through over the even split is the idea of 3C
INTENDED = {("3C-bill", "÷ 4 = 12.40 each")}


def label_svg(t, w=COLW, size=24, fam="Inter", weight=700, fill=INK, lh=1.35):
    lines = wrap(t, fam, size, w - 8, weight)
    h = int(len(lines) * size * lh + size * 0.4)
    p = Piece("label", w, h, 1)
    for i, ln in enumerate(lines):
        p.text(ln, 0, size + i * size * lh, fam, size, fill, weight, id=ln[:30])
    return p.svg()


def pieces_html(ps):
    if len(ps) == 1:
        return ps[0].svg()
    if len(ps) == 4:  # carousel: 2x2
        rows = [ps[:2], ps[2:]]
        return ('<div style="display:flex;flex-direction:column;gap:12px;width:600px">' + "".join(
            f'<div style="display:flex;flex-direction:row;gap:12px;width:600px">{a.svg()}{b.svg()}</div>'
            for a, b in rows) + "</div>")
    story, link, mpu = ps  # banners
    return (f'<div style="display:flex;flex-direction:row;gap:16px;width:600px">{story.svg()}'
            f'<div style="display:flex;flex-direction:column;gap:16px;width:368px">{link.svg()}{mpu.svg()}</div></div>')


def safe_width(W, H):
    """check.py pads by a quarter of the long side and rounds it to pixels; at a width where that pad is not a whole
    number of pixels, the text-only render lands half a pixel off and every text reads as 'covered'. Pick a width where
    pad and canvas are whole pixels."""
    for m in (1, 2, 4, 3):
        width = int(W * m)
        if (0.25 * max(W, H) * m).is_integer():
            return width
    return int(W)


def run_check(ps):
    env = dict(os.environ, PYTHONWARNINGS="ignore::RuntimeWarning",
               FONTCONFIG_FILE=str(HERE / "out/fonts.conf"))
    (HERE / "out/fonts.conf").write_text(
        '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>'
        '<include ignore_missing="yes">/opt/homebrew/etc/fonts/fonts.conf</include>'
        f'<dir>{FONTS}</dir></fontconfig>')
    res = []
    for p in ps:
        r = subprocess.run([sys.executable, str(ROOT / ".agents/skills/antialgorithm/scripts/check.py"),
                            str(OUT / f"{p.name}.svg"), "--width", str(safe_width(p.W, p.H)),
                            "--min-text", "0.6" if p.name.startswith("3") else "1.2"], capture_output=True, text=True, env=env)
        probs = [l.strip()[2:] for l in r.stdout.splitlines() if l.strip().startswith("- ")]
        res.append((p.name, probs))
    return res


def build(check=False, briefs=None, tag="", rnd="", intended=()):
    global FULL
    briefs = briefs or BRIEFS
    INTENDED_ALL = set(INTENDED) | set(intended)
    report = {}
    if check:  # first pass: every piece at full size, checked
        FULL = True
        for b in briefs:
            for title, fn, note in b["options"]:
                ps = fn()
                report[title] = run_check(ps if isinstance(ps, list) else [ps])
        FULL = False
    for b in briefs:
        cols = []
        for title, fn, note in b["options"]:
            ps = fn()
            ps = ps if isinstance(ps, list) else [ps]
            chk = ""
            if check:
                res = report[title]
                bad = [f"{n}: {pr}" for n, prs in res for pr in prs
                       if not any(n == a and pr.startswith(f"text '{t}':") for a, t in INTENDED_ALL)]
                chk = ("check.py: no text problems in " + str(len(ps)) + (" pieces" if len(ps) > 1 else " piece")
                       ) if not bad else "check.py: " + "; ".join(bad)
            cols.append(
                f'<div style="display:flex;flex-direction:column;gap:14px;width:{COLW}px">'
                + label_svg(title, size=26) + pieces_html(ps)
                + label_svg(note, size=17, weight=400, fill="#4A403A", lh=1.4)
                + (label_svg(chk, size=14, weight=400, fill="#2F7D3A" if chk.endswith(("piece", "pieces")) else "#B3261E")
                   if chk else "")
                + "</div>")
        head = (label_svg(f"Test brief {b['no']} · {b['kind']} · FeedMe" + (f" · {rnd}" if rnd else ""), w=1900, size=40)
                + label_svg(b["sentence"], w=1500, size=20, weight=400, fill="#4A403A", lh=1.45)
                + label_svg("25 Nov 2026 · Vetto Studio test · 3 options, different in kind (antialgorithm) · "
                            "every text, colour and shape is an editable layer · names and amounts in mocks are "
                            "examples" + (" · " + b["extra"] if b.get("extra") else ""), w=1900, size=15, weight=400, fill=GREY))
        board = (f'<div style="width:1900px;background:#FFFFFF;padding:60px;display:flex;flex-direction:column;'
                 f'gap:30px;line-height:0">'
                 f'<div style="display:flex;flex-direction:column;gap:10px;width:1900px">{head}</div>'
                 f'<div style="display:flex;flex-direction:row;gap:{GAP}px;width:1900px">{"".join(cols)}</div>'
                 + label_svg(b["rec"], w=1900, size=22, fill=INK) + "</div>")
        (HERE / f"board-{b['no']}{tag}.html").write_text(board)
    if check:
        (OUT / f"check-report{tag}.json").write_text(json.dumps(report, indent=1))
        for k, v in report.items():
            for n, prs in v:
                print(("OK  " if not prs else "BAD ") + n, *prs, sep="\n      " if prs else "")


if __name__ == "__main__":
    build(check="--check" in sys.argv)
