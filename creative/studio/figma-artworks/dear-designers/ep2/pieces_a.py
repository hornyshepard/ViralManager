"""Cases 1-5: invented brands in the style of One Wish Willow, ACME, Morley, Wonka, Red Apple. 1080x1350 each."""
import math
from kit import T, spaced, star, heart, svg, width

W, H = 1080, 1350


# ------------------------------------------------------------------ 1  Do-Over Matches (One Wish Willow: 60s one-ink print)
def c1():
    CREAM, RED = "#F2E4C9", "#D3222A"
    out = {}
    b = []
    b.append(T(W / 2, 150, "Amaze your friends!", "SnellRoundhand-Black", 72, RED, anchor="middle")[0])
    for x, y, r in [(120, 110, 22), (960, 130, 18), (90, 330, 14), (1000, 360, 24), (150, 820, 16), (950, 860, 20)]:
        b.append(star(x, y, r, RED))
    for x, y, s in [(200, 250, 16), (880, 260, 14), (980, 700, 12)]:
        b.append(heart(x, y, s, RED))
    # the box
    bx, by, bw, bh = 150, 300, 780, 300
    b.append(f'<rect x="{bx}" y="{by}" width="{bw}" height="{bh}" rx="14" fill="{RED}"/>')
    b.append(f'<rect x="{bx + 20}" y="{by + 20}" width="{bw - 40}" height="{bh - 40}" rx="8" fill="{CREAM}"/>')
    b.append(T(W / 2, by + 165, "Do-Over", "Calistoga", 132, RED, anchor="middle")[0])
    b.append(spaced(W / 2, by + 225, "STRIKE ONE · TAKE IT BACK", "Courier Prime", 26, RED, 4, anchor="middle"))
    b.append(f'<circle cx="{bx + bw - 30}" cy="{by + 20}" r="64" fill="{RED}"/>')
    b.append(T(bx + bw - 30, by + 12, "ONLY", "Courier Prime", 20, CREAM, anchor="middle")[0])
    b.append(T(bx + bw - 30, by + 46, "1", "Calistoga", 44, CREAM, anchor="middle")[0])
    s, y = T(W / 2, 740, "You only get one do-over.", "Calistoga", 80, RED, maxw=900, lh=1.05, anchor="middle"); b.append(s)
    b.append(T(W / 2, y + 100, "Use it wisely.", "SnellRoundhand-Black", 70, RED, anchor="middle")[0])
    s, _ = T(W / 2, 1020, "Strike the match, close your eyes, take back one thing you said. Results may vary. Not valid on birthdays.",
             "Courier Prime", 24, RED, maxw=820, lh=1.35, anchor="middle"); b.append(s)
    b.append(f'<rect x="0" y="{H - 180}" width="{W}" height="180" fill="{RED}"/>')
    b.append(T(64, H - 100, "NEED HELP?", "Calistoga", 40, CREAM)[0])
    b.append(T(64, H - 52, "CALL TODAY!", "Calistoga", 40, CREAM)[0])
    b.append(T(W - 64, H - 70, "1-800-DO-OVER", "Calistoga", 64, CREAM, anchor="end")[0])
    out["a"] = svg(W, H, "\n".join(b), CREAM, "c1a")

    b = []
    # ribbon banner: How it works
    cy = 170
    b.append(f'<polygon points="140,{cy - 40} 200,{cy - 40} 175,{cy} 200,{cy + 40} 140,{cy + 40} 100,{cy}" fill="{RED}"/>')
    b.append(f'<polygon points="940,{cy - 40} 880,{cy - 40} 905,{cy} 880,{cy + 40} 940,{cy + 40} 980,{cy}" fill="{RED}"/>')
    b.append(f'<rect x="190" y="{cy - 58}" width="700" height="116" rx="6" fill="{RED}"/>')
    b.append(T(W / 2, cy + 22, "HOW IT WORKS", "Calistoga", 64, CREAM, anchor="middle")[0])
    steps = [("Slide the drawer.", "Pick one match. Only one. We counted."),
             ("Strike it.", "Think of the thing you wish you hadn't done. Be specific."),
             ("Blow it out.", "That's it. Do the thing over, and do it better this time.")]
    y = 360
    for i, (h, d) in enumerate(steps, 1):
        b.append(f'<circle cx="170" cy="{y}" r="62" fill="{RED}"/>')
        b.append(T(170, y + 26, str(i), "Calistoga", 76, CREAM, anchor="middle")[0])
        b.append(T(270, y - 10, h, "Calistoga", 52, RED)[0])
        s, _ = T(270, y + 40, d, "Courier Prime", 26, RED, maxw=680, lh=1.3); b.append(s)
        y += 210
    # price burst
    b.append(star(800, 1090, 170, RED, points=16, inner=.82))
    b.append(T(800, 1065, "ONLY", "Calistoga", 40, CREAM, anchor="middle")[0])
    b.append(T(800, 1135, "$6.99", "Calistoga", 80, CREAM, anchor="middle")[0])
    b.append(T(110, 1050, "As seen", "SnellRoundhand-Black", 64, RED)[0])
    b.append(T(110, 1130, "on TV!", "SnellRoundhand-Black", 64, RED)[0])
    for x, y, r in [(470, 1020, 14), (520, 1180, 18), (980, 1260, 12), (60, 1240, 16)]:
        b.append(star(x, y, r, RED))
    out["b"] = svg(W, H, "\n".join(b), CREAM, "c1b")
    return out


# ------------------------------------------------------------------ 2  OMNICO (ACME: no fixed logo, every box in other type)
def c2():
    SKY, BOOK, SPINE, CREAM, SAND = "#86C6D3", "#E0552D", "#B23C1E", "#F8EAD0", "#F0D49B"
    out = {}
    b = []
    b.append(f'<rect x="0" y="1080" width="{W}" height="270" fill="{SAND}"/>')
    bx, by, bw, bh = 170, 170, 740, 980
    b.append(f'<rect x="{bx}" y="{by}" width="{bw}" height="{bh}" rx="12" fill="{BOOK}"/>')
    b.append(f'<rect x="{bx}" y="{by}" width="70" height="{bh}" rx="12" fill="{SPINE}"/>')
    cx = bx + 70 + (bw - 70) / 2
    b.append(T(cx, 400, "OMNICO", "Rockwell-Bold", 128, CREAM, anchor="middle")[0])
    b.append(T(cx, 500, "Mail Order", "BigCaslon-Medium", 82, CREAM, anchor="middle")[0])
    b.append(T(cx, 590, "CATALOG", "Copperplate-Bold", 80, CREAM, anchor="middle")[0])
    b.append(f'<rect x="{cx - 230}" y="640" width="460" height="3" fill="{CREAM}"/>')
    b.append(T(cx, 710, "No. 7 · Spring 1951", "Didot-Italic", 40, CREAM, anchor="middle")[0])
    s, _ = T(cx, 830, "Everything for the determined customer", "Futura-CondensedExtraBold", 54, CREAM, maxw=560, lh=1.05, anchor="middle"); b.append(s)
    b.append(T(cx, 1060, "We ship anywhere. Even there.", "Rockwell-Regular", 32, CREAM, anchor="middle")[0])
    out["a"] = svg(W, H, "\n".join(b), SKY, "c2a")

    b = []
    b.append(f'<rect x="0" y="0" width="{W}" height="300" fill="{SKY}"/>')
    boxes = [
        (80, 120, "#3D7CC9", "INSTANT TUNNEL", "Phosphate-Solid", 70, "Just paint it on a cliff and walk through.", "HelveticaNeue-CondensedBold", "OMNICO", "Rockwell-Bold"),
        (560, 120, "#C8402B", "Bottled Tailwind", "SnellRoundhand-Black", 64, "Uncork for 40 mph. Point away from face.", "Didot-Italic", "omnico", "Futura-Bold"),
        (80, 700, "#F4E7C8", "SPRING-LOADED SHOES", "DINCondensed-Bold", 70, "Size 9 to 14. Springs not included.", "Rockwell-Regular", "Omnico Co.", "BigCaslon-Medium"),
        (560, 700, "#E78A2E", "Sunset in a Can", "Didot-Bold", 66, "Open after 7 pm. Contents may set.", "Copperplate", "OMNICO", "Copperplate-Bold"),
    ]
    for x, y, col, name, f, sz, sub, sf, mk, mf in boxes:
        ink = "#3B2A20" if col == "#F4E7C8" else CREAM
        b.append(f'<rect x="{x}" y="{y}" width="440" height="520" rx="10" fill="{col}"/>')
        b.append(T(x + 220, y + 80, mk, mf, 40, ink, anchor="middle")[0])
        b.append(f'<rect x="{x + 40}" y="{y + 104}" width="360" height="3" fill="{ink}"/>')
        s, yy = T(x + 220, y + 210, name, f, sz, ink, maxw=380, lh=1.0, anchor="middle"); b.append(s)
        s, _ = T(x + 220, yy + 90, sub, sf, 28, ink, maxw=360, lh=1.25, anchor="middle"); b.append(s)
    out["b"] = svg(W, H, "\n".join(b), SAND, "c2b")
    return out


# ------------------------------------------------------------------ 3  Pemberton gum (Morley: the generic stand-in pack)
def pack(x, y, w, h, roof, ground, name, nf, crest, ink, sub):
    p = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{w * .02:.1f}" fill="{ground}"/>']
    r1, r2 = h * .36, h * .2
    p.append(f'<polygon points="{x},{y} {x + w},{y} {x + w},{y + r1} {x + w / 2},{y + r2} {x},{y + r1}" fill="{roof}"/>')
    p.append(T(x + w / 2, y + h * .52, crest, "BodoniOrnamentsITCTT", w * .14, "#B08A3C", anchor="middle")[0])
    size = min(w * .19, w * .84 / (width(name, nf, 100) / 100))
    p.append(T(x + w / 2, y + h * .7, name, nf, size, ink, anchor="middle")[0])
    p.append(spaced(x + w / 2, y + h * .79, sub, "Copperplate-Bold", w * .045, ink, w * .012, anchor="middle"))
    return "\n".join(p)


def c3():
    TABLE, RED, WHITE, INK = "#D9D2C5", "#C8102E", "#FBFAF6", "#2A2422"
    out = {}
    b = [pack(250, 180, 580, 900, RED, WHITE, "Pemberton", "BodoniSvtyTwoITCTT-Bold", "k", INK, "CHEWING GUM")]
    b.append(T(W / 2, 1180, "20 sticks · peppermint · since 1948", "Didot-Italic", 36, INK, anchor="middle")[0])
    out["a"] = svg(W, H, "\n".join(b), TABLE, "c3a")

    b = []
    b.append(T(W / 2, 150, "One prop, three decades", "Didot-Bold", 60, "#F3EDE2", anchor="middle")[0])
    versions = [(45, "#F1E6CC", "#A5262B", "Didot-Italic", "1948"), (390, "#FFFFFF", "#C8102E", "BodoniSvtyTwoITCTT-Bold", "1966"),
                (735, "#FFFFFF", "#D9792A", "Futura-Bold", "2014")]
    for x, g, roof, nf, yr in versions:
        b.append(pack(x, 300, 300, 480, roof, g, "Pemberton", nf, "k", INK, "CHEWING GUM"))
        b.append(T(x + 150, 870, yr, "Didot-Bold", 48, "#F3EDE2", anchor="middle")[0])
    s, _ = T(W / 2, 1040, "Any film can put it on a table. Nobody owns it, everyone reads it in half a second.",
             "Didot-Italic", 38, "#F3EDE2", maxw=860, lh=1.3, anchor="middle"); b.append(s)
    out["b"] = svg(W, H, "\n".join(b), "#2F5248", "c3b")
    return out


# ------------------------------------------------------------------ 4  Ottoline (Wonka: gold script on aubergine)
GOLD = ('<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8A5A1C"/>'
        '<stop offset=".45" stop-color="#F6D58E"/><stop offset="1" stop-color="#A8711F"/></linearGradient>')


def c4():
    AUB, PINK = "#2E0B27", "#F2C4D6"
    out = {}
    b = []
    b.append(f'<rect x="40" y="40" width="{W - 80}" height="{H - 80}" fill="none" stroke="url(#gold)" stroke-width="3"/>')
    b.append(f'<rect x="56" y="56" width="{W - 112}" height="{H - 112}" fill="none" stroke="url(#gold)" stroke-width="1.5"/>')
    b.append(spaced(W / 2, 300, "EST. 1887", "Didot", 30, "#D9B26A", 10, anchor="middle"))
    b.append(T(W / 2, 640, "Ottoline", "SnellRoundhand-Black", 230, "#E3B868", anchor="middle")[0])
    b.append(f'<path d="M230 720 C400 680 700 790 880 700 C900 690 920 700 910 712" fill="none" stroke="url(#gold)" stroke-width="8" stroke-linecap="round"/>')
    b.append(T(W / 2, 850, "Chocolatier of Improbable Things", "Didot-Italic", 50, PINK, anchor="middle")[0])
    b.append(T(W / 2, 1180, "Sold only in shops that smell of cocoa", "Didot", 28, "#D9B26A", anchor="middle")[0])
    out["a"] = svg(W, H, "\n".join(b), AUB, "c4a", GOLD)

    b = []
    stripes = ["#F28C28", "#E85A9B", "#F6C945", "#3B1A12", "#E85A9B", "#F28C28", "#F6C945"]
    y = 860
    for i in range(16):
        b.append(f'<rect x="0" y="{y + i * 30}" width="{W}" height="18" fill="{stripes[i % len(stripes)]}"/>')
    b.append(f'<rect x="90" y="200" width="900" height="460" rx="8" fill="#5B1E5F"/>')
    b.append(f'<rect x="90" y="200" width="160" height="460" fill="#4A174E"/>')
    b.append(f'<rect x="830" y="200" width="160" height="460" fill="#4A174E"/>')
    b.append(T(540, 450, "Ottoline", "SnellRoundhand-Black", 150, "#E3B868", anchor="middle")[0])
    b.append(T(540, 540, "Midnight Caramel · 72%", "Didot-Italic", 38, PINK, anchor="middle")[0])
    b.append(T(540, 780, "The wrapper and the merch share one stripe.", "Didot-Italic", 34, "#D9B26A", anchor="middle")[0])
    out["b"] = svg(W, H, "\n".join(b), "#3B1A12", "c4b", GOLD)
    return out


# ------------------------------------------------------------------ 5  Ripe Plum (Red Apple: bold serif + glossy fruit)
PLUM = ('<radialGradient id="plum" cx=".38" cy=".35" r=".75"><stop offset="0" stop-color="#B0528F"/>'
        '<stop offset=".55" stop-color="#7A2468"/><stop offset="1" stop-color="#3E0C35"/></radialGradient>')


def fruit(cx, cy, s):
    p = [f'<ellipse cx="{cx}" cy="{cy}" rx="{260 * s}" ry="{280 * s}" fill="url(#plum)"/>',
         f'<path d="M{cx} {cy - 270 * s} C{cx - 20 * s} {cy - 240 * s} {cx - 20 * s} {cy - 120 * s} {cx - 5 * s} {cy - 40 * s}" '
         f'fill="none" stroke="#5A2A6A" stroke-width="{6 * s}" stroke-opacity=".5"/>',
         f'<path d="M{cx + 5 * s} {cy - 270 * s} C{cx + 10 * s} {cy - 320 * s} {cx + 30 * s} {cy - 350 * s} {cx + 50 * s} {cy - 365 * s}" '
         f'fill="none" stroke="#5B3A1E" stroke-width="{14 * s}" stroke-linecap="round"/>',
         f'<path d="M{cx + 40 * s} {cy - 330 * s} C{cx + 110 * s} {cy - 420 * s} {cx + 220 * s} {cy - 380 * s} {cx + 240 * s} {cy - 360 * s} '
         f'C{cx + 180 * s} {cy - 300 * s} {cx + 90 * s} {cy - 290 * s} {cx + 40 * s} {cy - 330 * s} Z" fill="#3E8E3A"/>']
    # the window reflection: four panes
    wx, wy, pw, ph = cx - 170 * s, cy - 170 * s, 46 * s, 52 * s
    for i in range(2):
        for j in range(2):
            p.append(f'<rect x="{wx + i * (pw + 10 * s):.1f}" y="{wy + j * (ph + 10 * s):.1f}" width="{pw:.1f}" height="{ph:.1f}" rx="{8 * s:.1f}" fill="#FFFFFF" fill-opacity=".78"/>')
    return "\n".join(p)


def c5():
    RED, DARK = "#D7262E", "#7A0F17"
    out = {}
    b = [fruit(540, 900, 1.0)]
    for word, y in [("Ripe", 250), ("Plum", 470)]:
        b.append(T(546, y + 8, word, "Calistoga", 230, DARK, anchor="middle")[0])
        b.append(T(540, y, word, "Calistoga", 230, RED, anchor="middle")[0])
    b.append(spaced(W / 2, 1290, "SODA · EST. 1994", "Copperplate-Bold", 28, DARK, 6, anchor="middle"))
    out["a"] = svg(W, H, "\n".join(b), "#FFFFFF", "c5a", PLUM)

    b = []
    b.append(fruit(540, 460, .62))
    b.append(T(W / 2, 830, "Ripe Plum", "Calistoga", 130, "#FFFFFF", anchor="middle")[0])
    b.append(spaced(W / 2, 900, "SUMMER SESSIONS", "Copperplate-Bold", 40, "#FFE7EC", 8, anchor="middle"))
    acts = ["The Low Tides", "Marta Velasco", "Okonkwo Brothers", "Small Hours", "Petra Lind", "The Pit Stops"]
    for i, a in enumerate(acts):
        b.append(T(W / 2, 1000 + i * 46, a, "Rockwell-Bold" if i < 2 else "Rockwell-Regular", 40 if i < 2 else 32, "#FFFFFF", anchor="middle")[0])
    b.append(T(W / 2, 1300, "12-14 July · Tuin van Noord, Rotterdam", "Didot-Italic", 30, "#FFE7EC", anchor="middle")[0])
    out["b"] = svg(W, H, "\n".join(b), RED, "c5b", PLUM)
    return out


ALL = [c1, c2, c3, c4, c5]
