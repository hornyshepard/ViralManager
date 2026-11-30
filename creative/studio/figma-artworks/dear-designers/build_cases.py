#!/usr/bin/env python3
"""One row per case of the Dear Designers episode (SAMgFYbs5ws): 4 captures from the video (cases/, picked by hand,
the hosts' webcams cropped out), the studio, the hosts' verdict in one line, and which Naaf conclusion it feeds.
Writes out/cases-*.html for the DesignAgent html_to_design bridge. Captures are the studios' work: internal study only.

  python3 creative/studio/figma-artworks/dear-designers/build_cases.py
"""
import base64, io, json
from pathlib import Path
from PIL import Image
from build import text, PAPER, INK, MUTED, WHITE

HERE = Path(__file__).resolve().parent
CASES = HERE / "cases"
OUT = HERE / "out"

ROWS = [
    ("01-toledo-2031", "Toledo 2031", "Plural Branding", "0:07", "01 · 08",
     "A familiar modular logo made interesting by one metaphor: crystals that grow together, like the city's three cultures. The bid still lost."),
    ("02-london-design-festival", "London Design Festival 2025", "Pentagram, Domenic Lippa", "2:48", "03",
     "Readable, but hardly new: the same 'connection' idea, redone every year for 18 years."),
    ("03-art-house-new-york", "Art House New York", "Pentagram, Paula Scher", "4:33", "02",
     "A and H drawn by hand as a house. So primitive it borders on genius: simple, quick, authentic. The High Line H is the same move."),
    ("04-hsbc-svns", "HSBC SVNS rugby sevens", "Further", "6:10", "01 · 04",
     "Seven rays for seven players, redrawn for each host city under 'Chase the Sun'. The style does not feel like sport."),
    ("05-philadelphia-museum-of-art", "Philadelphia Museum of Art", "Gretel", "8:16", "04 · 06 · 07",
     "The griffin was already on the roof. One emblem, with changing proportions and type, keeps it alive. The new name read as 'FART' and was rolled back."),
    ("06-jardin-botanique-geneve", "Jardin Botanique de Genève", "Base Design", "10:23", "05",
     "The pictures are the hero, the palette is taken from them, and the brand stays quieter than the garden. The hosts' favourite."),
    ("07-nite-caps", "Ginger Table Nite Caps", "WDW", "12:26", "02",
     "Cocktail gumdrops as a gift: unexpected, fun, a story on the box. The T is a cocktail glass."),
    ("08-canva-germany", "Canva Germany, 'Work Your Magic'", "Stink Studios", "13:27", "context",
     "Much design only needs to exist, and tools now cover it. The hosts' bet: ideas and an author's hand still need designers."),
]

IMG_H, GAP, M, COL = 360, 16, 48, 560
IMG_W = round(IMG_H * 1396 / 1080)


def data_url(p, w=1000):
    im = Image.open(p).convert("RGB")
    im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    b = io.BytesIO(); im.save(b, "JPEG", quality=82)
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()


index = json.loads((CASES / "index.json").read_text())
W = M + COL + 4 * IMG_W + 3 * GAP + M
H = M + IMG_H + 40 + M

for n, (key, name, studio, start, concl, verdict) in enumerate(ROWS, 1):
    shots = [e for e in index if e["case"] == key]
    b = [f'<rect id="row-{n}-card" width="{W}" height="{H}" rx="16" fill="{WHITE}"/>']
    s, y = text(M, M + 30, f"{n:02d}  {name}", 32, INK, maxw=COL - 32, lh=1.15, tid=f"row-{n}-name"); b.append(s)
    s, y = text(M, y + 40, studio, 22, MUTED, tid=f"row-{n}-studio"); b.append(s)
    s, y = text(M, y + 52, verdict, 24, INK, maxw=COL - 40, lh=1.35, tid=f"row-{n}-verdict"); b.append(s)
    lab = "Naaf conclusion " + concl if concl != "context" else "Context for all eight"
    s, _ = text(M, M + IMG_H + 30, f"{lab} · video from {start}", 20, MUTED, tid=f"row-{n}-meta"); b.append(s)
    for k, e in enumerate(shots):
        x = M + COL + k * (IMG_W + GAP)
        b.append(f'<image id="row-{n}-shot-{k}" x="{x}" y="{M}" width="{IMG_W}" height="{IMG_H}" '
                 f'href="{data_url(CASES / e["file"])}" preserveAspectRatio="xMidYMid slice"/>')
        sec = e["second"]
        s, _ = text(x, M + IMG_H + 30, f"{sec // 60}:{sec % 60:02d}", 20, MUTED, tid=f"row-{n}-t-{k}"); b.append(s)
    svg = (f'<svg id="dd-case-{n}" xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">'
           + "\n".join(b) + "</svg>")
    (OUT / f"cases-{n:02d}.html").write_text(f'<div style="line-height:0;width:{W}px">{svg}</div>')
    print(n, key, len(shots), "shots", round(len(svg) / 1e6, 2), "MB")

# the heading above the rows
hw, hh = W, 200
b = []
s, _ = text(0, 70, "The eight cases, as shown in the video", 56, INK, tid="cases-title"); b.append(s)
s, _ = text(0, 130, "Dear Designers, 17 Mar 2026 (youtube.com/watch?v=SAMgFYbs5ws). Captures of the studios' published work, for internal study only. Webcams cropped out.",
            24, MUTED, maxw=hw, tid="cases-line"); b.append(s)
svg = f'<svg id="dd-cases-head" xmlns="http://www.w3.org/2000/svg" width="{hw}" height="{hh}" viewBox="0 0 {hw} {hh}"><rect width="{hw}" height="{hh}" fill="{PAPER}"/>' + "\n".join(b) + "</svg>"
(OUT / "cases-00-head.html").write_text(f'<div style="line-height:0;width:{hw}px">{svg}</div>')
print("row size", W, H)
