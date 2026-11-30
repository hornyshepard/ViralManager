#!/usr/bin/env python3
"""Round 2 of the test briefs: 3 new options per brief, different in kind from round 1 and from each other.

  python3 creative/studio/figma-artworks/test-briefs/build2.py --check   # writes board-<n>-r2.html + out/*.svg
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build as B  # noqa: E402
from build import (Piece, measure, wrap, ig_box, field_and_button, nav,  # noqa: E402
                   CREAM, INK, PINK, PAPER, YEL, MINT, SKY, ORA, LIL, GREY, CK, SK, LK, MK)

B.FONTFILES[("Bodoni Moda", 400)] = "BodoniModa-Italic.ttf"
B.FONTFILES[("Anton", 400)] = "Anton-Regular.ttf"

# the cafe photo at full size (1536x2752): green screen keyed to paper; usable screen x 645..997, y 1092..1640
CAFE = "cafe-screen.jpg"
SCREEN = (645, 1092, 997, 1640)


def mapper(crop, x, y, w):
    s = w / (crop[2] - crop[0])
    return lambda px, py: (x + (px - crop[0]) * s, y + (py - crop[1]) * s)


def cpill(p, t, cx, y, h, fam, size, fill, fg, w=700, id="CTA"):
    bw = measure(t, fam, size, w) + 1.1 * h
    p.pill(t, cx - bw / 2, y, h, fam, size, fill, fg, w, id=id)


# ================================================================ brief 1
def ad_canal():
    p = Piece("1D-canal-table", 1080, 1350, 0.5, CREAM)
    crop = (307, 956, 1331, 1904)
    p.image(CAFE, 0, 0, 1080, 1000, crop=crop, id="Photo canal-side table (AI stock, phone library)")
    m = mapper(crop, 0, 0, 1080)
    x0, y0 = m(SCREEN[0], SCREEN[1])
    x1, _ = m(SCREEN[2], SCREEN[3])
    ix, iw = x0 + 22, (x1 - x0) - 44
    p.text("Group order", ix, y0 + 62, "Onest", 30, INK, 700, id="Screen title")
    p.text("4 people · 1 order", ix, y0 + 96, "Onest", 22, GREY, id="Screen sub")
    for i, (nme, dish) in enumerate([("Sanne", "pasta"), ("Daan", "pesto pasta"), ("Ahmed", "sushi"),
                                     ("You", "poke bowl")]):
        yy = y0 + 124 + i * 92
        p.rect(ix, yy, iw, 80, "#F1ECE4", rx=16, id=f"Row {nme}")
        p.text(nme, ix + 16, yy + 34, "Onest", 24, INK, 700, id=f"Who {nme}")
        p.text(dish, ix + 16, yy + 64, "Onest", 22, GREY, id=f"Dish {nme}")
        p.circle(ix + iw - 28, yy + 40, 12, MINT, id=f"Picked {nme}")
    p.text("Everyone picks their own.", 64, 1100, "Lilita One", 80, INK, id="Headline")
    p.text("Sign up, get €10.", 64, 1262, "Onest", 40, INK, id="Offer")
    p.pill("Get Feed Me", 1016, 1196, 96, "Onest", 36, PINK, PAPER, id="CTA", anchor="end")
    return p.save()


def ad_native_frank():
    p = Piece("1E-native-frank", 1080, 1350, 0.5, "#F0DC10")
    p.image("frank-v1b.jpg", 0, 0, 1080, 1350, id="Photo Frank Mey v1b")
    ig_box(p, ["me waiting for the group", "chat to pick a restaurant"], 540, 930, 54, fam="TikTok Sans")
    p.rect(40, 1230, 1000, 84, PINK, rx=12, id="Platform CTA bar")
    p.text("Sign up, get €10", 540, 1284, "TikTok Sans", 36, PAPER, 700, anchor="middle", id="CTA text")
    return p.save()


def ad_tally():
    p = Piece("1F-tally", 1080, 1350, 0.5, CREAM)
    p.rough = 1.2
    p.text("Tie. Again.", 64, 190, "Lilita One", 120, INK, id="Headline")
    p.text("Friday, 6 people, 1 vote each", 64, 262, "Onest", 36, GREY, id="Context")
    for i, (dish, n) in enumerate([("sushi", 2), ("pizza", 2), ("poke", 1), ("'whatever'", 1)]):
        y = 420 + i * 140
        p.text(dish, 64, y, "Lilita One", 76, INK, id=f"Dish {dish}")
        for j in range(n):
            x = 620 + j * 56
            p.rect(x, y - 78, 16, 96, INK, rx=8, id=f"Tally {dish} {j+1}")
        p.line(64, y + 40, 1016, y + 40, "#E2D3B0", 3, id=f"Row line {dish}")
    p.text("Everyone gets their own.", 64, 1070, "Lilita One", 80, PINK, id="Answer")
    p.text("Sign up, get €10.", 64, 1262, "Onest", 40, INK, id="Offer")
    p.pill("Get Feed Me", 1016, 1196, 96, "Onest", 36, INK, PAPER, id="CTA", anchor="end")
    return p.save()


# ================================================================ brief 2
def notes_slide(name, title, items, foot=None, first=False):
    p = Piece(name, 1080, 1350, CK, "#FFFFFF")
    p.text("‹ Notes", 50, 110, "Onest", 42, "#D9A000", 700, id="Back")
    p.text("25 November 2026 at 19:42", 540, 200, "Onest", 30, "#9A928B", anchor="middle", id="Date")
    y = 320
    if title:
        y = p.block(title, 70, 320, "Instrument Sans", 70, INK, 940, lh=1.15, w=700) + 110
    for it in items:
        y = p.block(it, 70, y, "Onest", 48, INK, 940, lh=1.3) + 92
    if foot:
        p.text(foot, 70, 1250, "Onest", 34, "#9A928B", id="Foot")
    return p.save()


def car_notes():
    return [
        notes_slide("2D-1", "rules for our group order (pls read)",
                    ["1. 'idk' is not an answer", "2. no veto without a counter-offer",
                     "3. whoever says 'anything' gets pizza"]),
        notes_slide("2D-2", None, ["4. nobody orders for everyone", "5. whoever picks the place doesn't carry the bags",
                                   "6. no 'let me look at the menu' after 20:00"]),
        notes_slide("2D-3", None, ["7. tie = everyone gets their own", "8. Sanne this one is about you"]),
        notes_slide("2D-4", None, ["9. we use a Feed Me group order now", "(one order, everyone picks)"],
                    foot="edited by Lotte"),
    ]


def car_signs():
    bg, gold, cream, f = "#1B1530", "#E8C170", "#F4E9D8", "Bodoni Moda"
    s = []
    p = Piece("2E-1", 1080, 1350, CK, bg)
    p.text("the group order", 540, 560, f, 110, cream, anchor="middle", italic=True, id="Title 1")
    p.text("signs", 540, 740, f, 220, gold, anchor="middle", italic=True, id="Title 2")
    p.text("find yours", 540, 1180, f, 52, cream, anchor="middle", italic=True)
    s.append(p.save())
    for n, pair in [(2, [("Aries", "orders for everyone, pays for no one.")]
                     + [("Virgo", "reads the menu for 40 minutes, gets fries.")]),
                    (3, [("Gemini", "wants sushi and pizza. both."), ("Pisces", "'not hungry.' eats your fries.")])]:
        p = Piece(f"2E-{n}", 1080, 1350, CK, bg)
        y = 330
        for sign, line in pair:
            p.text(sign, 540, y, f, 120, gold, anchor="middle", italic=True, id=f"Sign {sign}")
            end = p.block(line, 540, y + 110, f, 60, cream, 860, lh=1.2, anchor="middle", italic=True)
            y = end + 260
        s.append(p.save())
    p = Piece("2E-4", 1080, 1350, CK, bg)
    p.text("every sign", 540, 420, f, 120, gold, anchor="middle", italic=True)
    end = p.block("one Feed Me group order. everyone picks their own.", 540, 560, f, 64, cream, 860, lh=1.2,
                  anchor="middle", italic=True)
    p.text("tag your Aries", 540, 1150, f, 56, cream, anchor="middle", italic=True)
    s.append(p.save())
    return s


def car_review():
    s = []
    p = Piece("2F-1", 1080, 1350, CK, "#2B48FF")
    p.text("OUR GROUP CHAT", 80, 360, "Anton", 130, PAPER, id="Title 1")
    p.text("2026", 80, 760, "Anton", 400, PAPER, id="Year")
    p.text("the year in review", 80, 880, "TikTok Sans", 64, PAPER, 700)
    p.text("swipe →", 1000, 1270, "TikTok Sans", 44, PAPER, 700, anchor="end")
    s.append(p.save())
    p = Piece("2F-2", 1080, 1350, CK, "#FF6B2C")
    p.text("most said", 80, 300, "TikTok Sans", 64, INK, 700)
    p.text("'IDK, YOU PICK'", 80, 480, "Anton", 140, INK, id="Phrase")
    p.text("212", 80, 900, "Anton", 380, PAPER, id="Count")
    p.text("times", 80, 1010, "TikTok Sans", 72, INK, 700)
    s.append(p.save())
    p = Piece("2F-3", 1080, 1350, CK, "#00A86B")
    p.text("hours spent deciding", 80, 300, "TikTok Sans", 64, PAPER, 700)
    p.text("19", 80, 860, "Anton", 520, PAPER, id="Hours")
    p.text("food ordered in those hours: 0", 80, 1000, "TikTok Sans", 52, INK, 700)
    s.append(p.save())
    p = Piece("2F-4", 1080, 1350, CK, INK)
    p.text("fixed in December:", 80, 330, "TikTok Sans", 64, PAPER, 700)
    p.text("ONE FEED ME", 80, 520, "Anton", 150, PINK, id="Fix 1")
    p.text("GROUP ORDER.", 80, 690, "Anton", 150, PINK, id="Fix 2")
    p.text("everyone picks their own.", 80, 820, "TikTok Sans", 60, PAPER, 700)
    s.append(p.save())
    return s


# ================================================================ brief 3
def fit(p, end):
    p.H = -(-int(end + 70) // 4) * 4
    p.text("Feed Me · Netherlands", 20, p.H - 24, "Onest", 14, GREY, id="Footer")
    return p.save()


def land_excuses():
    p = Piece("3D-excuses", 390, 1000, 1, PAPER)
    nav(p)
    y = 128
    for i, q in enumerate(["“I'll pay you back tomorrow.”", "“Send me a payment request.”",
                           "“Wait, who had the extra fries?”", "“I only have cash.”", "“I paid last time!”"]):
        y = p.block(q, 20, y, "Lilita One", 30, INK if i % 2 == 0 else "#8A7F77", 350, lh=1.08) + 46
    y = p.block("Soon, nobody has to ask.", 20, y + 20, "Lilita One", 40, PINK, 350, lh=1.05)
    y = p.block("Split pay for group orders is coming to Feed Me: everyone pays their own part before the order "
                "goes out.", 20, y + 38, "Onest", 17, "#4A403A", 350, lh=1.4)
    end = field_and_button(p, y + 26)
    return fit(p, end)


def land_compare():
    p = Piece("3E-now-soon", 390, 1000, 1, CREAM)
    nav(p)
    y = p.block("Split pay is coming to group orders.", 20, 128, "Lilita One", 40, INK, 350, lh=1.05)
    y = p.block("Here is what changes.", 20, y + 36, "Onest", 17, "#4A403A", 350, lh=1.4) + 28
    cw, gap = 167, 16
    p.text("Now", 20, y, "Onest", 15, GREY, 700, id="Now label")
    p.text("Soon", 20 + cw + gap, y, "Onest", 15, PINK, 700, id="Soon label")
    y += 14
    rows = [("One person pays €49.60.", "Four people pay their own part."),
            ("They send 3 payment requests.", "The order goes out when all have paid."),
            ("They wait. And wait.", "Nobody chases anyone.")]
    for a, b in rows:
        la, lb = wrap(a, "Onest", 15, cw - 28), wrap(b, "Onest", 15, cw - 28)
        h = 30 + 21 * max(len(la), len(lb))
        p.rect(20, y, cw, h, "#FFFFFF", rx=14, id="Now cell")
        p.rect(20 + cw + gap, y, cw, h, PINK, rx=14, id="Soon cell")
        for i, ln in enumerate(la):
            p.text(ln, 34, y + 26 + i * 21, "Onest", 15, INK, id=f"Now {ln}")
        for i, ln in enumerate(lb):
            p.text(ln, 34 + cw + gap, y + 26 + i * 21, "Onest", 15, PAPER, 700, id=f"Soon {ln}")
        y += h + 10
    end = field_and_button(p, y + 24)
    return fit(p, end)


def land_photo():
    p = Piece("3F-photo-hero", 390, 1000, 1, CREAM)
    nav(p)
    crop = (400, 900, 1250, 1815)
    p.image(CAFE, 0, 70, 390, 420, crop=crop, id="Photo canal-side table (AI stock, phone library)")
    m = mapper(crop, 0, 70, 390)
    x0, y0 = m(SCREEN[0], SCREEN[1])
    x1, _ = m(SCREEN[2], SCREEN[3])
    ix, iw = x0 + 10, (x1 - x0) - 20
    p.text("Split pay", ix, y0 + 32, "Onest", 13, INK, 700, id="Screen title")
    for i, (nme, st, col) in enumerate([("Sanne", "paid", MINT), ("Daan", "paid", MINT), ("Ahmed", "waiting", YEL),
                                        ("You", "paid", MINT)]):
        yy = y0 + 46 + i * 30
        p.rect(ix, yy, iw, 24, "#F1ECE4", rx=6, id=f"Row {nme}")
        p.text(nme, ix + 6, yy + 16, "Onest", 11, INK, 700, id=f"Who {nme}")
        p.text(st, ix + iw - 6, yy + 16, "Onest", 11, GREY, anchor="end", id=f"Status {nme}")
        p.circle(ix + iw - measure(st, "Onest", 11) - 14, yy + 12, 4, col, id=f"Dot {nme}")
    y = p.block("Pay your own part. Even in a group.", 20, 546, "Lilita One", 40, INK, 350, lh=1.05)
    y = p.block("Split pay for group orders is coming to Feed Me. The order goes out when everyone has paid.", 20,
                y + 36, "Onest", 17, "#4A403A", 350, lh=1.4)
    end = field_and_button(p, y + 26)
    return fit(p, end)


# ================================================================ brief 4
def ban_plates():
    acc = [YEL, MINT, SKY, ORA, LIL]
    a = Piece("4D-story", 1080, 1920, SK, CREAM)
    a.text("5 cravings.", 80, 380, "Lilita One", 150, INK, id="Line 1")
    for i, c in enumerate(acc):
        a.circle(140 + i * 200, 660, 90, c, id="Plate")
    a.circle(540, 1120, 260, PINK, id="Plate pink")
    a.text("1 order.", 540, 1150, "Lilita One", 110, PAPER, anchor="middle", id="Line 2")
    cpill(a, "Get Feed Me", 540, 1600, 140, "Onest", 60, INK, PAPER)
    b = Piece("4D-link", 1200, 628, LK, CREAM)
    b.text("5 cravings.", 70, 170, "Lilita One", 110, INK, id="Line 1")
    for i, c in enumerate(acc):
        b.circle(130 + i * 130, 300, 52, c, id="Plate")
    b.circle(960, 314, 190, PINK, id="Plate pink")
    b.text("1 order.", 960, 338, "Lilita One", 76, PAPER, anchor="middle", id="Line 2")
    b.pill("Get Feed Me", 70, 450, 100, "Onest", 44, INK, PAPER, id="CTA")
    c = Piece("4D-mpu", 300, 250, MK, CREAM)
    c.text("5 cravings.", 16, 46, "Lilita One", 32, INK, id="Line 1")
    for i, col in enumerate(acc):
        c.circle(30 + i * 30, 84, 12, col, id="Plate")
    c.circle(232, 160, 60, PINK, id="Plate pink")
    c.text("1 order.", 232, 168, "Lilita One", 24, PAPER, anchor="middle", id="Line 2")
    c.pill("Get Feed Me", 16, 194, 40, "Onest", 16, INK, PAPER, id="CTA")
    return [a.save(), b.save(), c.save()]


def ban_dutch():
    a = Piece("4E-story", 1080, 1920, SK, PINK)
    end = a.block("Wat eten we?", 80, 700, "Lilita One", 230, PAPER, 920, lh=0.98)
    a.block("Iedereen kiest zelf. Eén bestelling.", 80, end + 160, "Onest", 64, PAPER, 920, lh=1.25, w=700)
    a.pill("Probeer Feed Me", 80, 1640, 140, "Onest", 58, PAPER, INK, id="CTA")
    b = Piece("4E-link", 1200, 628, LK, PINK)
    b.text("Wat eten we?", 70, 230, "Lilita One", 150, PAPER, id="Headline")
    b.text("Iedereen kiest zelf. Eén bestelling.", 70, 330, "Onest", 44, PAPER, 700, id="Sub")
    b.pill("Probeer Feed Me", 70, 440, 100, "Onest", 42, PAPER, INK, id="CTA")
    c = Piece("4E-mpu", 300, 250, MK, PINK)
    c.text("Wat eten we?", 16, 66, "Lilita One", 44, PAPER, id="Headline")
    c.block("Iedereen kiest zelf. Eén bestelling.", 16, 104, "Onest", 16, PAPER, 260, lh=1.3, w=700)
    c.pill("Probeer Feed Me", 16, 186, 42, "Onest", 16, PAPER, INK, id="CTA")
    return [a.save(), b.save(), c.save()]


def ban_print():
    a = Piece("4F-story", 1080, 1920, SK, PAPER)
    a.rough = 2.0
    a.circle(470, 1000, 360, YEL, id="Riso yellow")
    a.circle(610, 1090, 360, PINK, id="Riso pink")
    a.block("Can't decide?", 80, 380, "Lilita One", 170, INK, 920, lh=1.0)
    a.text("Don't.", 610, 1150, "Lilita One", 220, PAPER, anchor="middle", id="Answer")
    a.pill("Get Feed Me", 80, 1660, 140, "Onest", 60, INK, PAPER, id="CTA")
    b = Piece("4F-link", 1200, 628, LK, PAPER)
    b.rough = 2.0
    b.circle(820, 290, 230, YEL, id="Riso yellow")
    b.circle(930, 350, 230, PINK, id="Riso pink")
    b.text("Can't decide?", 70, 200, "Lilita One", 96, INK, id="Headline")
    b.text("Don't.", 930, 395, "Lilita One", 130, PAPER, anchor="middle", id="Answer")
    b.pill("Get Feed Me", 70, 440, 100, "Onest", 44, INK, PAPER, id="CTA")
    c = Piece("4F-mpu", 300, 250, MK, PAPER)
    c.rough = 1.0
    c.circle(200, 140, 70, YEL, id="Riso yellow")
    c.circle(226, 166, 70, PINK, id="Riso pink")
    c.text("Can't decide?", 16, 50, "Lilita One", 30, INK, id="Headline")
    c.text("Don't.", 226, 180, "Lilita One", 40, PAPER, anchor="middle", id="Answer")
    c.pill("Get Feed Me", 16, 194, 40, "Onest", 16, INK, PAPER, id="CTA")
    return [a.save(), b.save(), c.save()]


# ================================================================ boards
R1 = {b["no"]: b for b in B.BRIEFS}
BRIEFS2 = [
    dict(no=1, kind="Ad creatives", sentence=R1[1]["sentence"],
         extra="the cafe photo is AI stock from the phone library; its green screen now shows an editable group basket",
         options=[
             ("D · The canal-side table", ad_canal,
              "The usual pick here is a food close-up. This goes to a hand holding the group basket over a canal-side "
              "table because the app runs in the Netherlands and the brief asks for a real moment, picture first."),
             ("E · Breaks the brief: native look", ad_native_frank,
              "The usual pick for a paid ad is brand type. This goes to a TikTok caption over Frank because our "
              "branded sign-up ads got 208,500 views at 0.04 likes per 100, the weakest of all 74 posts."),
             ("F · The tally (hand-made)", ad_tally,
              "The usual pick here is a slogan. This goes to a hand-drawn vote count of cravings because craving "
              "posts got 9.4 likes per 100 views, our best topic after friends. Shapes roughened with rough.py."),
         ],
         rec="Recommended: D. It is the only piece that shows the product working in a real Dutch moment. Test E "
             "once against round 1 B: the branded sign-up ads were our weakest posts."),
    dict(no=2, kind="Instagram carousel", sentence=R1[2]["sentence"],
         extra="the numbers in F are jokes, not data · check.py's 'off the edge' on F is a false alarm (Anton is not "
               "installed for the checker; measured with the real font the longest line is 800 of 1000 px)",
         options=[
             ("D · The notes app", car_notes,
              "The usual pick here is a designed list. This goes to a notes-app screenshot because about 90% of our "
              "organic content should look like a person posting, and nothing looks more like one."),
             ("E · The group order signs", car_signs,
              "The usual pick here is 'types of people'. This goes to star signs in Instagram's Elegant italic "
              "because a sign is something people tag a friend under, and all 74 posts got 0 comments."),
             ("F · Year in review", car_review,
              "The usual pick here is a seasonal sale. This goes to a year-in-review of the group chat because those "
              "posts flood feeds in early December, and this one rides that week without anyone's design."),
         ],
         rec="Recommended: D. It reads as a person posting, which is how our organic content should look. F only if "
             "it can go out before the year-in-review week."),
    dict(no=3, kind="Landing page (fake-door)", sentence=R1[3]["sentence"],
         options=[
             ("D · The excuses", land_excuses,
              "The usual pick here is a headline that explains. This page opens on the lines people actually send "
              "after a group dinner, because a reader recognises their own chat before they read a claim."),
             ("E · Now vs soon", land_compare,
              "The usual pick here is a list of benefits. This goes to a plain now/soon table because the brief asks "
              "for plain and direct, and the change fits in three rows."),
             ("F · Photo hero", land_photo,
              "The usual pick here is a phone mock on a colour. This goes to a phone in a hand at a canal-side table "
              "because it puts the feature where it is used, in the Netherlands."),
         ],
         rec="Recommended: D. People recognise their own group chat in one read. All three still say 'coming soon': "
             "the feature is not built."),
    dict(no=4, kind="Banners", sentence=R1[4]["sentence"],
         extra="E is in Dutch: needs the team's OK before any use",
         options=[
             ("D · Six plates", ban_plates,
              "The usual pick here is a food photo. This goes to the book's five accent colours as five cravings and "
              "the pink as the one order, because shapes read at 300×250 where sentences do not."),
             ("E · In Dutch (needs your OK)", ban_dutch,
              "The usual pick here is English copy. This goes to 'Wat eten we?' because the app runs in the "
              "Netherlands and every piece so far was in English."),
             ("F · Printed by hand", ban_print,
              "The usual pick here is a slick web banner. This goes to a riso-print look with misregistered circles "
              "because Marino asked for originality over copy and the team wants pieces to feel human-made."),
         ],
         rec="Recommended: F for web display, it does not look like a banner; D for stories. E only after your OK on "
             "Dutch copy."),
]

if __name__ == "__main__":
    FALSE_ALARMS = {("2F-1", "OUR GROUP CHAT"), ("2F-2", "'IDK, YOU PICK'"), ("2F-4", "ONE FEED ME"),
                    ("2F-4", "GROUP ORDER.")}
    B.build(check="--check" in sys.argv, briefs=BRIEFS2, tag="-r2", rnd="round 2", intended=FALSE_ALARMS)
