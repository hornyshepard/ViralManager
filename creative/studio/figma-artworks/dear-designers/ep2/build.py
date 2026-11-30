#!/usr/bin/env python3
"""Episode 2 of the Dear Designers study: "Fictional Brands. Design in Cinema" (youtube.com/watch?v=j6P72PWgS5A).
For each of the 10 cases: a reference card (4 captures from the video, the hosts' verdict, what was taken) and two
pieces for an invented brand drawn in that case's style. Writes out/*.html for the DesignAgent bridge and preview.html.

  python3 creative/studio/figma-artworks/dear-designers/ep2/build.py
"""
import base64, io, json, sys
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from kit import T, svg, FONTS  # noqa: E402
import pieces_a, pieces_b  # noqa: E402

OUT = HERE / "out"
OUT.mkdir(exist_ok=True)
CASES = HERE / "cases"
PAPER, INK, MUTED, WHITE = "#F4F3F0", "#1C1A1B", "#6B6865", "#FFFFFF"

REFS = [
    ("01-one-wish-willow", "One Wish Willow", "Film 'Obsession' (2025); box drawn by the director's mother", "0:53",
     "A real product sold from a film: a retro TV ad, a real site, a phone line that answers. Gen Z bought it on TikTok. Mid-century one-colour print and hand-drawn graphics; today that look costs more than full colour.",
     "Do-Over Matches: one red ink on cream, Cooper-like headline, script, stars and hearts, the 'call today' band."),
    ("02-acme", "ACME", "Looney Tunes, from the 1920s", "3:14",
     "Not a logo but many inscriptions: every box set in whatever type came to hand, as real firms did then. Today it is the placeholder name in SaaS demos.",
     "OMNICO: no fixed logo. Each box and the catalogue set in a different face, flat cartoon colours, gag products."),
    ("03-morley", "Morley", "Prop house Earl Hays Press, from the 1960s", "4:47",
     "A generic stand-in any film can use, owned by no one, close enough to the famous pack to read in half a second. Changed from film to film. 10 out of 10.",
     "Pemberton: the same red-roof pack language, moved to chewing gum (no tobacco), and three versions to show the drift."),
    ("04-wonka", "Wonka", "1971, 2005, 2023 (Pentagram)", "6:22",
     "Three rebrands, bolder than most real companies. The 2023 lettering, typeface and merch did the work. They laughed at the capital P, then took it back.",
     "Ottoline: gold script on aubergine, a swash, a wrapper and a striped band shared with the merch."),
    ("05-red-apple", "Red Apple", "Quentin Tarantino's films", "7:26",
     "His own brand, carried through all his films. Looks super modern: remove the tobacco, add a line-up and it is a festival poster. A viewer: the window in the apple recalls Home Alone.",
     "Ripe Plum: bold stacked serif with a dark offset, glossy fruit with a window reflection, then the festival poster they joked about."),
    ("06-oceanic-airlines", "Oceanic Airlines", "Lost (2004), and many films since", "8:55",
     "Made by every rule of a real airline: island dots, a soft round mark, no joke in it. Even the ticket on screen for one frame carries the logo.",
     "Lagoona Ferries: concentric ring, hand-wobbled dots, heavy geometric sans with spaced caps, a boarding pass with every detail."),
    ("07-mendls", "Mendl's", "The Grand Budapest Hotel (2014), Annie Atkins", "10:45",
     "A prestige pastry shop shown as the amplified form of its category. Wes Anderson's world became a reference board of its own. Nit: caps and boxes use different logo styles.",
     "Konditorei Liebl's: red filigree label, script over serif caps, the pink box with the blue ribbon."),
    ("08-lumon", "Lumon", "Severance (2022), Tansy Michaud", "13:06",
     "The most thought-through fictional brand: a squared, wide 70s grotesk and a globe for scale. Season 2 dropped the globe and the O became a screen. Nit: the rounded O looks smaller.",
     "HOLTEC: squared wide letters drawn by hand, the O as a screen, the globe lines, teal retro hardware and a polite, uneasy memo."),
    ("09-territory-studio", "Territory Studio", "Silo, Dune: Prophecy, Blade Runner 2049", "16:38",
     "Screens real enough not to be noticed: thin lines, high contrast, a dark ground, everything glows. Pause it and it is nonsense, on purpose, with deep craft behind.",
     "Undercroft archive UI: a ring of 36 amber lights, hairlines, tiny mono labels, glyph markers, an aged paper record."),
    ("10-afc-richmond", "AFC Richmond", "Ted Lasso (2020), Luisa Pissurno", "19:39",
     "Only a crest and a kit, yet it reached FIFA and Nike. The A is drawn wrong and it hardly matters: she caught the second-division nerve exactly. Viewers saw a deer, not a dog.",
     "A.F.C. Harwick: shield with a red edge, a white emblem, yellow ribbon, split-colour kit with a faint star pattern and a script sponsor."),
]


def data_url(p, w=900):
    im = Image.open(p).convert("RGB")
    im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    b = io.BytesIO(); im.save(b, "JPEG", quality=80)
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()


index = json.loads((CASES / "index.json").read_text())


def ref_card(n, key, name, who, start, verdict, took):
    w, h, m = 1000, 1350, 48
    b = []
    s, y = T(m, 96, f"{n:02d}  {name}", "HelveticaNeue-Medium", 44, INK); b.append(s)
    s, y = T(m, y + 44, who, "HelveticaNeue", 24, MUTED, maxw=w - 2 * m); b.append(s)
    s, y = T(m, y + 56, verdict, "HelveticaNeue", 26, INK, maxw=w - 2 * m, lh=1.38); b.append(s)
    s, y = T(m, y + 52, "Taken for the invented brand: " + took, "HelveticaNeue-Medium", 24, "#353BA7", maxw=w - 2 * m, lh=1.38); b.append(s)
    shots = [e for e in index if e["case"] == key]
    iw = (w - 2 * m - 16) / 2
    ih = iw * 1080 / 1390
    top = h - m - 30 - 2 * ih - 16
    for k, e in enumerate(shots):
        x = m + (k % 2) * (iw + 16)
        yy = top + (k // 2) * (ih + 16)
        b.append(f'<image x="{x:.1f}" y="{yy:.1f}" width="{iw:.1f}" height="{ih:.1f}" href="{data_url(CASES / e["file"])}" preserveAspectRatio="xMidYMid slice"/>')
    b.append(T(m, h - m, f"Captures from the video, from {start}. Studios' and films' work, internal study only.", "HelveticaNeue", 20, MUTED)[0])
    return svg(w, h, "\n".join(b), WHITE, f"ref{n}"), top


pieces = {}
for f in pieces_a.ALL + pieces_b.ALL:
    pieces[len(pieces) + 1] = f()

for n, r in enumerate(REFS, 1):
    s, top = ref_card(n, *r)
    if top < 640:
        print("WARN ref text may collide", n, round(top))
    (OUT / f"{n:02d}-ref.html").write_text(f'<div style="line-height:0;width:1000px">{s}</div>')
    for k in ("a", "b"):
        (OUT / f"{n:02d}-{k}.html").write_text(f'<div style="line-height:0;width:1080px">{pieces[n][k]}</div>')

# episode heading
heads = [
    "A fictional brand is its category turned up: more pastry shop than a pastry shop, more airline than an airline.",
    "Small details sell the world: a ticket seen for one frame, a memo, a phone line that answers.",
    "No fixed logo can still be a system, if every piece sounds like the same firm (ACME).",
    "A stand-in must read in half a second and belong to no one (Morley).",
    "In film a rebrand can be bolder than in life (Wonka); a crest with a wrong A can still reach Nike (Richmond).",
    "The test is crossing into real life: Willow sold out, Richmond is in FIFA, Lumon has a LinkedIn page.",
]
b = []
s, y = T(0, 80, "Dear Designers, episode 2: Fictional Brands. Design in Cinema", "HelveticaNeue-Medium", 56, INK); b.append(s)
s, y = T(0, y + 50, "16 Sep 2026 · youtube.com/watch?v=j6P72PWgS5A · 10 cases · each row: the case, then an invented brand drawn in its style (no real names, logos or characters copied).",
         "HelveticaNeue", 26, MUTED, maxw=3200); b.append(s)
y += 80
for i, t in enumerate(heads):
    b.append(T(0 + (i % 2) * 1640, y + (i // 2) * 60, f"{i + 1:02d}  {t}", "HelveticaNeue", 28, INK, maxw=1560)[0])
hh = int(y + 3 * 60 + 20)
s = svg(3280, hh, "\n".join(b), PAPER, "ep2-head")
(OUT / "00-head.html").write_text(f'<div style="line-height:0;width:3280px">{s}</div>')
print("head height", hh)

# local preview with the fonts loaded
faces = "".join(f"@font-face{{font-family:'{k}';src:url('{Path(p).as_uri()}')}}" if i is None and not p.startswith("/System")
                else f"@font-face{{font-family:'{k}';src:local('{k}')}}" for k, (p, i) in FONTS.items())
rows = []
for n in range(1, 11):
    rows.append('<div style="display:flex;gap:60px;margin-bottom:60px">' + "".join(
        (OUT / f"{n:02d}-{k}.html").read_text() for k in ("ref", "a", "b")) + "</div>")
(OUT / "preview.html").write_text(f"<!doctype html><meta charset=utf-8><style>{faces}body{{background:#ccc;padding:40px}}</style>" + "".join(rows))
print("ok")
