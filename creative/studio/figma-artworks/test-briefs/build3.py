#!/usr/bin/env python3
"""Round 3 of the test briefs. Four options come from antialgorithm seeds drawn on 25 Nov (region kept: the
Netherlands; colours kept: the brand's): spray stencil + two rivals, cut-out letters, one detail very close, letters
built from the subject, neon tubes. The others use what rounds 1-2 never did: Fred May (PS2), long magazine copy,
a business crowd, an FAQ-first page, a poll.

  python3 creative/studio/figma-artworks/test-briefs/build3.py --check   # writes board-<n>-r3.html + out/*.svg
"""
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build as B  # noqa: E402
import build2 as B2  # noqa: E402,F401  (registers Anton and Bodoni Moda)
from build import (Piece, measure, wrap, ig_box, field_and_button, nav,  # noqa: E402
                   CREAM, INK, PINK, PAPER, YEL, MINT, SKY, ORA, LIL, GREY, CK, SK, LK, MK)
from build2 import mapper, cpill, fit, CAFE, SCREEN  # noqa: E402

B.FONTFILES[("Source Serif 4", 400)] = "SourceSerif4-Regular.ttf"
B.FONTFILES[("Dancing Script", 400)] = "DancingScript-Variable.ttf"
SERIF, MONO = "Source Serif 4", "Space Mono"
GAME = "#1A1F6B"


def cursor(p, x, y, s, fill):
    """A play-triangle cursor (Space Mono has no ▶)."""
    p.poly([(x, y - s), (x + s * 0.9, y - s / 2), (x, y)], fill, id="Cursor")


def game_box(p, x, y, w, h, name=None):
    p.rect(x, y, w, h, GAME, rx=18, id="Dialog box", stroke=PAPER, sw=6)
    p.rect(x + 14, y + 14, w - 28, h - 28, None, rx=10, id="Dialog inner line", stroke="#5A63C8", sw=2)
    if name:
        nw = measure(name, MONO, 30) + 40
        p.rect(x + 40, y - 26, nw, 52, YEL, rx=8, id="Name tag")
        p.text(name, x + 60, y + 10, MONO, 30, INK, id="Name tag text")


# ================================================================ brief 1
def ad_rivals():
    p = Piece("1G-rivals-stencil", 1080, 1350, 0.5, YEL)
    p.rough = 1.0
    p.poly([(0, 0), (1080, 0), (1080, 470), (0, 800)], PINK, id="Pizza side")
    p.text("PIZZA", 60, 400, "Anton", 260, PAPER, id="PIZZA")
    p.rect(40, 300, 700, 12, PINK, id="Stencil bridge pizza")
    p.text("SUSHI", 1020, 1010, "Anton", 260, INK, anchor="end", id="SUSHI")
    p.rect(380, 910, 680, 12, YEL, id="Stencil bridge sushi")
    p.circle(540, 640, 128, PAPER, id="Badge")
    p.text("both.", 540, 666, "Lilita One", 76, INK, anchor="middle", id="Badge text")
    p.rect(0, 1080, 1080, 270, INK, id="Bottom band")
    p.text("Everyone gets their own.", 64, 1170, "Lilita One", 66, PAPER, id="Headline")
    p.text("Sign up, get €10.", 64, 1262, "Onest", 36, "#D9CFC6", id="Offer")
    p.pill("Get Feed Me", 1016, 1206, 90, "Onest", 34, PINK, PAPER, id="CTA", anchor="end")
    return p.save()


def ad_longcopy():
    p = Piece("1H-long-copy", 1080, 1350, 0.5, "#F7F3EA")
    p.image(CAFE, 0, 0, 1080, 520, crop=(0, 120, 1536, 860), id="Photo canal terrace (AI stock, phone library)")
    end = p.block("Six friends. Six cravings. One order, and nobody had to give in.", 64, 620, SERIF, 62, INK, 952,
                  lh=1.12)
    cols = ["It starts at 19:00 in the group chat. Someone wants sushi. Someone wants pizza. Someone says "
            "'anything', which is never true.",
            "With Feed Me, one person starts a group order. Each friend picks their own dish. It all comes as one "
            "order, to one door.",
            "New to Feed Me? Sign up and a €10 voucher appears in your account straight away. Then start the group "
            "and let everyone choose."]
    top, cw, gap = end + 80, 296, 32
    for i, c in enumerate(cols):
        p.block(c, 64 + i * (cw + gap), top, SERIF, 23, "#2B2420", cw, lh=1.42, id=f"Column {i+1}")
    p.line(64, 1196, 1016, 1196, INK, 2, id="Rule")
    p.text("Feed Me", 64, 1272, "Lilita One", 54, INK, id="Name")
    p.pill("Sign up, get €10", 1016, 1222, 76, "Onest", 28, PINK, PAPER, id="CTA", anchor="end")
    return p.save()


def ad_fred_dialog():
    p = Piece("1I-fred-dialog", 1080, 1350, 0.5, "#0EC46B")
    p.image("fred-pic2a.jpg", 0, 0, 1080, 1350, id="Fred May pic2a (approved ref)")
    p.rect(40, 40, 330, 120, INK, rx=12, id="HUD")
    p.text("PARTY  6", 64, 90, MONO, 30, PAPER, id="HUD party")
    p.text("HUNGER", 64, 136, MONO, 30, PAPER, id="HUD hunger")
    for i in range(6):
        p.rect(200 + i * 26, 112, 20, 26, PINK, id=f"Hunger {i+1}")
    game_box(p, 40, 840, 1000, 470, name="FRED MAY")
    p.block("The party can't agree on dinner. What do you do?", 90, 930, MONO, 34, PAPER, 900, lh=1.35)
    cursor(p, 90, 1090, 28, YEL)
    p.text("Start a group order", 136, 1090, MONO, 34, YEL, id="Choice 1")
    p.text("Scroll for 40 more minutes", 136, 1150, MONO, 34, "#8E95D8", id="Choice 2")
    p.text("Sign up, get €10", 990, 1262, MONO, 28, PAPER, anchor="end", id="Offer")
    return p.save()


# ================================================================ brief 2
def car_quest():
    s = []
    p = Piece("2G-1", 1080, 1350, CK, YEL)
    p.image("fred-v5.jpg", 0, 0, 1080, 1350, id="Fred May v5 (approved ref)")
    p.rect(60, 70, 420, 90, INK, rx=10, id="Banner")
    p.text("NEW QUEST", 96, 132, MONO, 44, YEL)
    game_box(p, 40, 1000, 1000, 290)
    p.text("FEED THE PARTY", 90, 1120, MONO, 70, PAPER, id="Quest name")
    p.text("party size: 6 · swipe", 90, 1210, MONO, 36, "#B9BEF0", id="Quest sub")
    s.append(p.save())
    p = Piece("2G-2", 1080, 1350, CK, "#10153F")
    p.text("PARTY MEMBER: DAAN", 90, 200, MONO, 40, "#B9BEF0")
    game_box(p, 40, 420, 1000, 520, name="DAAN")
    p.text("'idk, you pick.'", 90, 560, MONO, 56, PAPER, id="Line")
    p.block("The party loses 10 minutes. Nobody is closer to dinner.", 90, 700, MONO, 38, "#B9BEF0", 900, lh=1.35)
    s.append(p.save())
    p = Piece("2G-3", 1080, 1350, CK, "#10153F")
    p.text("BOSS: THE MENU", 90, 220, MONO, 64, PINK)
    p.rect(90, 270, 900, 40, "#2A3070", rx=6, id="Boss HP track")
    p.rect(90, 270, 860, 40, PINK, rx=6, id="Boss HP")
    p.text("Too many dishes. 6 opinions.", 90, 420, MONO, 44, PAPER)
    game_box(p, 40, 620, 1000, 420)
    p.text("Your move?", 90, 740, MONO, 44, PAPER)
    cursor(p, 90, 860, 32, YEL)
    p.text("GROUP ORDER", 140, 860, MONO, 52, YEL, id="Choice 1")
    p.text("ASK AGAIN", 140, 950, MONO, 52, "#8E95D8", id="Choice 2")
    s.append(p.save())
    p = Piece("2G-4", 1080, 1350, CK, YEL)
    p.image("fred-laugh-a.jpg", 0, 0, 1080, 1350, id="Fred May laugh-a (approved ref)")
    game_box(p, 40, 930, 1000, 360)
    p.text("QUEST COMPLETE", 90, 1040, MONO, 64, YEL)
    p.text("+1 Feed Me group order", 90, 1130, MONO, 40, PAPER, id="Reward")
    p.text("everyone picked their own", 90, 1200, MONO, 36, "#B9BEF0", id="Reward sub")
    s.append(p.save())
    return s


def detail_slide(name, crop, caption, extra=None, ui=False):
    p = Piece(name, 1080, 1350, CK, INK)
    p.image(CAFE, 0, 0, 1080, 1350, crop=crop, id="Photo detail (AI stock, phone library)")
    if ui:
        m = mapper(crop, 0, 0, 1080)
        x0, y0 = m(SCREEN[0], SCREEN[1])
        x1, _ = m(SCREEN[2], SCREEN[3])
        ix, iw = x0 + 50, (x1 - x0) - 100
        p.text("Group order", ix, y0 + 140, "Onest", 60, INK, 700, id="Screen title")
        p.text("4 of 4 picked", ix, y0 + 220, "Onest", 48, GREY, id="Screen sub")
        p.rect(ix, y0 + 270, iw, 30, "#E6DFD3", rx=15, id="Progress track")
        p.rect(ix, y0 + 270, iw, 30, MINT, rx=15, id="Progress")
    ig_box(p, [caption], 540, 1080, 58, fam="TikTok Sans")
    if extra:
        p.text(extra, 540, 1270, "TikTok Sans", 38, PAPER, 700, anchor="middle", id="Name line")
    return p.save()


def car_detail():
    return [detail_slide("2H-1", (236, 1037, 656, 1562), "the fork: ready"),
            detail_slide("2H-2", (1050, 1150, 1470, 1675), "the lemonade: Mila's"),
            detail_slide("2H-3", (600, 1000, 1050, 1562), "the group order: done", ui=True),
            detail_slide("2H-4", (400, 60, 1000, 810), "the group chat: quiet", extra="Feed Me group order")]


RANSOM_FONTS = [("Anton", 400, False), ("Lilita One", 400, False), ("Courier Prime", 700, False),
                ("Bodoni Moda", 400, True), ("TikTok Sans", 700, False), ("Instrument Sans", 700, False),
                (SERIF, 400, False)]
CHIPS = [("#FFFFFF", INK), (YEL, INK), (PINK, PAPER), (INK, PAPER), (SKY, INK), ("#F2E6C9", INK), (ORA, INK)]


def ransom(p, lines, cx, y, size, seed=3):
    rnd = random.Random(seed)
    lh = size * 1.45
    for li, line in enumerate(lines):
        glyphs = []
        for ch in line:
            if ch == " ":
                glyphs.append(None)
                continue
            fam, w, it = rnd.choice(RANSOM_FONTS)
            sz = size * rnd.uniform(0.88, 1.12)
            glyphs.append((ch, fam, w, it, sz, measure(ch, fam, sz, w), rnd.choice(CHIPS), rnd.uniform(-8, 8)))
        total = sum((g[5] + size * 0.3) if g else size * 0.35 for g in glyphs)
        x = cx - total / 2
        base = y + li * lh
        for g in glyphs:
            if g is None:
                x += size * 0.35
                continue
            ch, fam, w, it, sz, gw, (bg, fg), dy = g
            p.rect(x, base - sz * 0.92 + dy, gw + size * 0.24, sz * 1.12, bg, rx=4, id=f"Chip {ch}")
            p.text(ch, x + size * 0.12, base + dy, fam, sz, fg, w, italic=it, id=f"Letter {ch}")
            x += gw + size * 0.3


def car_ransom():
    bg, typed, s = "#EDE3D1", "Courier Prime", []
    p = Piece("2I-1", 1080, 1350, CK, bg)
    ransom(p, ["WE HAVE", "YOUR GROUP", "CHAT"], 540, 470, 110, seed=11)
    p.text("read the demands →", 540, 1180, typed, 40, INK, 700, anchor="middle")
    s.append(p.save())
    p = Piece("2I-2", 1080, 1350, CK, bg)
    ransom(p, ["DEMANDS"], 540, 300, 110, seed=12)
    for i, t in enumerate(["1. one order.", "2. everyone picks their own.", "3. nobody says 'anything'."]):
        p.text(t, 110, 560 + i * 110, typed, 48, INK, 700)
    s.append(p.save())
    p = Piece("2I-3", 1080, 1350, CK, bg)
    ransom(p, ["NO ONE", "GETS HURT"], 540, 470, 110, seed=13)
    p.block("no one has to eat pizza again, Ahmed.", 540, 900, typed, 46, INK, 860, lh=1.3, w=700, anchor="middle")
    s.append(p.save())
    p = Piece("2I-4", 1080, 1350, CK, bg)
    ransom(p, ["FEED ME"], 540, 520, 130, seed=14)
    p.block("group order. you have been warned.", 540, 820, typed, 46, INK, 860, lh=1.3, w=700, anchor="middle")
    s.append(p.save())
    return s


# ================================================================ brief 3
def land_faq():
    p = Piece("3G-faq", 390, 1000, 1, PAPER)
    nav(p)
    y = p.block("Split pay for group orders", 20, 128, "Lilita One", 40, INK, 350, lh=1.05)
    y = p.block("Straight answers first.", 20, y + 36, "Onest", 17, "#4A403A", 350, lh=1.4) + 40
    qa = [("Is it live?", "No. It's coming. Join the waitlist and we'll email you once, when it is."),
          ("Do I pay for anyone else?", "No. You pay for what you picked."),
          ("When does the order go out?", "When everyone in the group has paid."),
          ("What if someone doesn't pay?", "We're still working that out. Tell us what you'd want.")]
    for q, a in qa:
        p.line(20, y - 22, 370, y - 22, "#E6DFD3", 1.5, id="Divider")
        p.text(q, 20, y, "Onest", 17, INK, 700, id=f"Q {q}")
        y = p.block(a, 20, y + 26, "Onest", 16, "#4A403A", 350, lh=1.4) + 54
    end = field_and_button(p, y - 10)
    return fit(p, end)


def land_strips():
    p = Piece("3H-four-receipts", 390, 1000, 1, CREAM)
    nav(p)
    y = p.block("One bill. Four receipts.", 20, 128, "Lilita One", 42, INK, 350, lh=1.05)
    top = y + 34
    people = [("SANNE", "poke bowl", "12.50", "PAID", MINT), ("DAAN", "pizza x2", "18.00", "PAID", MINT),
              ("AHMED", "sushi", "14.20", "WAITING", YEL), ("YOU", "fries", "4.90", "PAID", MINT)]
    sw, gap, h = 80, 10, 196
    for i, (n, item, amt, st, col) in enumerate(people):
        x = 20 + i * (sw + gap)
        p.rect(x, top, sw, h, "#FFFFFF", id=f"Strip {n}")
        zig = [(x, top + h)]
        for k in range(8):
            zig += [(x + 5 + k * 10, top + h + 6), (x + 10 + k * 10, top + h)]
        p.poly(zig, "#FFFFFF", id=f"Strip edge {n}")
        p.text(n, x + 8, top + 26, MONO, 11, INK, id=f"Name {n}")
        p.line(x + 8, top + 38, x + sw - 8, top + 38, INK, 1, dash=3, id="Strip rule")
        p.text(item, x + 8, top + 62, MONO, 11, INK, id=f"Item {n}")
        p.text(amt, x + sw - 8, top + 84, MONO, 11, INK, anchor="end", id=f"Amount {n}")
        p.line(x + 8, top + 100, x + sw - 8, top + 100, INK, 1, dash=3, id="Strip rule 2")
        p.text("TOTAL", x + 8, top + 122, MONO, 11, INK, id=f"Total label {n}")
        p.text(amt, x + sw - 8, top + 142, MONO, 11, INK, anchor="end", id=f"Total {n}")
        p.pill(st, x + 6, top + 158, 22, "Onest", 9.5, col, INK, padx=7, id=f"Status {n}")
    y = p.block("Each person pays their own part. The order goes out when every receipt says paid. Split pay is "
                "coming to Feed Me.", 20, top + h + 50, "Onest", 17, "#4A403A", 350, lh=1.4)
    end = field_and_button(p, y + 26)
    return fit(p, end)


def land_poll():
    p = Piece("3I-poll", 390, 1000, 1, PAPER)
    nav(p)
    y = p.block("Should group orders have split pay?", 20, 128, "Lilita One", 40, INK, 350, lh=1.05)
    y = p.block("Vote, and we'll email you once when it's ready.", 20, y + 36, "Onest", 17, "#4A403A", 350, lh=1.4)
    top = y + 28
    opts = ["Yes", "Obviously", "Only if Daan pays too"]
    p.rect(20, top, 350, 40 + len(opts) * 58, "#FFFFFF", rx=18, id="Poll card")
    p.text("Poll · 1 vote each", 40, top + 30, "Onest", 13, GREY, 700, id="Poll label")
    for i, o in enumerate(opts):
        yy = top + 44 + i * 58
        sel = i == 1
        p.rect(36, yy, 318, 46, PINK if sel else PAPER, rx=23, id=f"Option {o}", stroke=None if sel else "#E6DFD3",
               sw=1.5)
        p.circle(60, yy + 23, 9, PAPER if sel else "#FFFFFF", id=f"Radio {o}")
        if sel:
            p.circle(60, yy + 23, 4.5, PINK, id="Radio dot")
        p.text(o, 80, yy + 29, "Onest", 16, PAPER if sel else INK, 700 if sel else 400, id=f"Option text {o}")
    end = field_and_button(p, top + 40 + len(opts) * 58 + 24, label="Vote and join the waitlist")
    return fit(p, end)


# ================================================================ brief 4
def ban_crowd():
    acc = [YEL, MINT, SKY, ORA, LIL]

    def crowd(p, cols, rows, x0, y0, step, r, tx, ty, tr, size):
        pts = [(x0 + c * step, y0 + rr * step) for rr in range(rows) for c in range(cols)]
        for (x, y) in pts:
            p.line(x, y, tx, ty, "#E2D3B0", max(1.5, r * 0.08), id="Link")
        for i, (x, y) in enumerate(pts):
            p.circle(x, y, r, acc[(i * 3) % 5], id="Person")
        p.circle(tx, ty, tr, PINK, id="Order")
        p.text("1 order", tx, ty + size * 0.3, "Lilita One", size, PAPER, anchor="middle", id="Order text")

    a = Piece("4G-story", 1080, 1920, SK, CREAM)
    a.text("Team lunch?", 80, 330, "Lilita One", 150, INK, id="Headline")
    crowd(a, 6, 4, 165, 520, 150, 40, 540, 1240, 160, 80)
    a.block("Everyone picks their own. One order.", 540, 1520, "Onest", 52, INK, 920, lh=1.25, w=700,
            anchor="middle")
    cpill(a, "Get Feed Me", 540, 1680, 140, "Onest", 60, INK, PAPER)
    b = Piece("4G-link", 1200, 628, LK, CREAM)
    b.text("Team lunch?", 70, 140, "Lilita One", 100, INK, id="Headline")
    crowd(b, 6, 3, 100, 240, 80, 24, 960, 330, 130, 60)
    b.pill("Get Feed Me", 70, 470, 100, "Onest", 44, INK, PAPER, id="CTA")
    c = Piece("4G-mpu", 300, 250, MK, CREAM)
    c.text("Team lunch?", 16, 44, "Lilita One", 32, INK, id="Headline")
    crowd(c, 6, 3, 26, 80, 24, 8, 232, 150, 52, 20)
    c.pill("Get Feed Me", 16, 194, 40, "Onest", 16, INK, PAPER, id="CTA")
    return [a.save(), b.save(), c.save()]


def plate_line(p, t, x, y, size, fill, plates, id):
    """Lilita One text where every 'o' is a plate in a book accent; the words stay exactly as written."""
    xh = 0.506 * size
    k = 0
    seg = ""
    for ch in t + "\0":
        if ch in "o\0":
            if seg:
                x += p.text(seg, x, y, "Lilita One", size, fill, id=f"{id} {seg.strip() or 'space'}")
                seg = ""
            if ch == "o":
                ow = measure("o", "Lilita One", size)
                r = xh * 0.56
                p.circle(x + ow / 2, y - xh / 2, r, plates[k % len(plates)], id="Plate o")
                p.circle(x + ow / 2, y - xh / 2, r * 0.58, PAPER, id="Plate centre")
                k += 1
                x += ow
        else:
            seg += ch
    return x


def fit_size(t, maxw, cap):
    return min(cap, maxw / measure(t, "Lilita One", 1))


def ban_plates_letters():
    plates = [PINK, YEL, SKY, MINT, ORA, LIL]
    a = Piece("4H-story", 1080, 1920, SK, CREAM)
    s1 = fit_size("scrolling.", 920, 230)
    plate_line(a, "Stop", 80, 700, s1, INK, plates, "Stop")
    plate_line(a, "scrolling.", 80, 700 + s1 * 1.05, s1, INK, plates[1:], "scrolling")
    a.text("Just eat.", 80, 700 + s1 * 2.15, "Lilita One", s1, PINK, id="Just eat")
    a.pill("Get Feed Me", 80, 1640, 140, "Onest", 60, INK, PAPER, id="CTA")
    b = Piece("4H-link", 1200, 628, LK, CREAM)
    s2 = fit_size("Stop scrolling.", 1060, 150)
    plate_line(b, "Stop scrolling.", 70, 250, s2, INK, plates, "Line")
    b.text("Just eat.", 70, 250 + s2 * 1.05, "Lilita One", s2, PINK, id="Just eat")
    b.pill("Get Feed Me", 70, 470, 100, "Onest", 44, INK, PAPER, id="CTA")
    c = Piece("4H-mpu", 300, 250, MK, CREAM)
    s3 = fit_size("scrolling.", 200, 52)
    plate_line(c, "Stop", 16, 58, s3, INK, plates, "Stop")
    plate_line(c, "scrolling.", 16, 58 + s3 * 1.02, s3, INK, plates[1:], "scrolling")
    c.text("Just eat.", 16, 58 + s3 * 2.04, "Lilita One", s3, PINK, id="Just eat")
    c.pill("Get Feed Me", 16, 196, 40, "Onest", 16, INK, PAPER, id="CTA")
    return [a.save(), b.save(), c.save()]


def neon(p, t, cx, y, size, id):
    p.text(t, cx, y, "Dancing Script", size, PINK, 400, anchor="middle", id=f"{id} tube")
    p.text(t, cx - size * 0.012, y - size * 0.012, "Dancing Script", size * 1.0, "#FFC2DD", anchor="middle",
           id=f"{id} glow")


def ban_neon():
    bg = "#120E14"
    a = Piece("4I-story", 1080, 1920, SK, bg)
    a.rect(80, 360, 920, 900, None, rx=70, id="Neon frame", stroke=PINK, sw=10)
    a.rect(92, 372, 896, 876, None, rx=60, id="Neon frame core", stroke="#FFC2DD", sw=3)
    neon(a, "Open", 540, 680, 240, "Open")
    neon(a, "till everyone's", 540, 880, 110, "till")
    neon(a, "picked.", 540, 1080, 170, "picked")
    a.text("Feed Me group order", 540, 1440, "Onest", 52, PAPER, 700, anchor="middle", id="Name line")
    cpill(a, "Get Feed Me", 540, 1600, 140, "Onest", 60, PINK, PAPER)
    b = Piece("4I-link", 1200, 628, LK, bg)
    b.rect(40, 40, 720, 548, None, rx=50, id="Neon frame", stroke=PINK, sw=8)
    b.rect(50, 50, 700, 528, None, rx=42, id="Neon frame core", stroke="#FFC2DD", sw=2.5)
    neon(b, "Open till", 400, 250, 130, "Open till")
    neon(b, "everyone's picked.", 400, 420, 84, "picked")
    b.block("Feed Me group order", 810, 280, "Onest", 40, PAPER, 360, lh=1.2, w=700)
    b.pill("Get Feed Me", 810, 400, 90, "Onest", 36, PINK, PAPER, id="CTA")
    c = Piece("4I-mpu", 300, 250, MK, bg)
    c.rect(10, 10, 280, 160, None, rx=22, id="Neon frame", stroke=PINK, sw=4)
    c.rect(15, 15, 270, 150, None, rx=18, id="Neon frame core", stroke="#FFC2DD", sw=1.2)
    neon(c, "Open till", 150, 76, 46, "Open till")
    neon(c, "everyone's picked.", 150, 134, 30, "picked")
    c.pill("Get Feed Me", 16, 194, 40, "Onest", 16, PINK, PAPER, id="CTA")
    return [a.save(), b.save(), c.save()]


# ================================================================ boards
R1 = {b["no"]: b for b in B.BRIEFS}
BRIEFS3 = [
    dict(no=1, kind="Ad creatives", sentence=R1[1]["sentence"],
         extra="G comes from an antialgorithm seed (spray stencil, two rivals) · Fred May pictures are approved refs",
         options=[
             ("G · Two rivals (stencil)", ad_rivals,
              "The usual pick here is a product shot. This goes to the argument itself, pizza against sushi on a "
              "diagonal, sprayed like a stencil (seed), because the hook is a group that can't agree."),
             ("H · Long copy, magazine style", ad_longcopy,
              "The usual pick here is one short line. This goes to a long-copy magazine ad because the magazine study "
              "(11 Nov) found ads in hard times explain exactly how it works; this one spends 80 words on the how."),
             ("I · Fred May, game dialog", ad_fred_dialog,
              "The usual pick here is a photo of food. This goes to Fred May in a game dialog because Fred May (PS2) "
              "is one of our four accounts and his world is a 2000s game; the choice menu is the decision itself."),
         ],
         rec="Recommended: G. It is the hook drawn as a picture, readable at thumb size, and the badge answers it in "
             "one word. H is worth one test: it is the only ad that explains the product."),
    dict(no=2, kind="Instagram carousel", sentence=R1[2]["sentence"],
         extra="H and I come from antialgorithm seeds (one detail very close; cut-out letters) · check.py's flag on "
               "2I-3 'G' is its fallback font; in Figma the chips do not touch",
         options=[
             ("G · Fred May's quest", car_quest,
              "The usual pick here is a meme with a caption. This goes to a game quest with Fred May because the "
              "Fred May (PS2) account lives in that world, and a quest gives the swipe a reason: you want it to end."),
             ("H · One detail, very close", car_detail,
              "The usual pick here is the whole table in one shot. This goes to one detail per slide, very close "
              "(seed), so the swipe walks across one dinner and lands on the phone."),
             ("I · The ransom note", car_ransom,
              "The usual pick here is a meme template. This goes to a ransom note of cut-out letters (seed) because "
              "'we have your group chat' is a joke people forward to the group it is about."),
         ],
         rec="Recommended: I. It is the most forwardable, it reads as made by hand, and the last slide carries the "
             "name without an ad's look. G for the Fred May account."),
    dict(no=3, kind="Landing page (fake-door)", sentence=R1[3]["sentence"],
         options=[
             ("G · Straight answers first", land_faq,
              "The usual pick here is a hero that promises. This page answers 'is it live? no' first, because a "
              "fake-door test that hides it measures trust we then lose (Alina, 12 Nov: ads measure interest, not use)."),
             ("H · One bill, four receipts", land_strips,
              "The usual pick here is one bill with a total. This goes to the bill torn into four receipts, one per "
              "person, because that is exactly what the feature does."),
             ("I · The poll", land_poll,
              "The usual pick here is a sign-up form. This goes to a poll because all 74 posts got 0 comments: people "
              "don't write, they tap. The vote is the waitlist sign-up."),
         ],
         rec="Recommended: G. A fake-door test lives on trust, and this page keeps it. I is the best converter to "
             "try against it."),
    dict(no=4, kind="Banners", sentence=R1[4]["sentence"],
         extra="H and I come from antialgorithm seeds (letters built from the subject; neon tubes) · the tagline in H "
               "stays exactly as written",
         options=[
             ("G · A crowd: team lunch", ban_crowd,
              "The usual pick here is friends at dinner. This goes to a crowd of strangers, a whole office, because "
              "the 12 Nov meeting named business orders (one budget, many wishes) as a promising use."),
             ("H · Plates as letters", ban_plates_letters,
              "The usual pick here is the tagline in type. This builds the o's of the tagline from plates in the "
              "book's accents (seed), so the line stays exactly as written but reads as food."),
             ("I · Snack-bar neon", ban_neon,
              "The usual pick here is a flat banner. This goes to a snack-bar neon sign (seed) because late-night "
              "snack bars light Dutch streets, and the sign says it is open till everyone has picked."),
         ],
         rec="Recommended: H. The tagline stays exact and the brand shows without a logo. G only if business orders "
             "become a real test."),
]

INTENDED3 = {("2I-3", "G"), ("1G-rivals-stencil", "PIZZA"), ("1G-rivals-stencil", "SUSHI"),
             ("4I-story", "Open"), ("4I-story", "till everyone's"), ("4I-story", "picked."),
             ("4I-link", "Open till"), ("4I-link", "everyone's picked."),
             ("4I-mpu", "Open till"), ("4I-mpu", "everyone's picked.")}

if __name__ == "__main__":
    B.build(check="--check" in sys.argv, briefs=BRIEFS3, tag="-r3", rnd="round 3", intended=INTENDED3)
