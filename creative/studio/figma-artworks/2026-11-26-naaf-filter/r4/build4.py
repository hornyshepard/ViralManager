#!/usr/bin/env python3
"""Naaf round 4: K (canal) pushed further. impeccable `bolder`: amplify what K already owns (the waterline, the
newspaper voice) with one decisive move, quiet the rest. The move: the Dutch newspaper death notice, written for one
bike, half under the waterline. Plus a carousel where the swipe raises the water (fills the audit's format gap) and
a 3-frame story storyboard for motion. Facts: 12,000 to 15,000 bikes a year (Guinness World Records; Waternet).

  python3 creative/studio/figma-artworks/2026-11-26-naaf-filter/r4/build4.py
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "r3"))
import build3 as r3  # noqa: E402

b, text, rect, flooded = r3.b, r3.text, r3.rect, r3.flooded
BRICK, CANAL, WHITE, ALGAE = r3.BRICK, r3.CANAL, r3.WHITE_K, "#9DB3AB"
INK, PAPER = "#121212", "#F4F2EC"
r3.OUT = HERE / "out"
r3.OUT.mkdir(exist_ok=True)
svg = r3.svg
FACT = "Waternet pulls 12,000 to 15,000 bikes a year out of Amsterdam's water (Guinness World Records)."


def water(y, h, op=.86):
    """The canal over everything below the line, so what sinks stays faintly visible."""
    return [rect(0, y, 1080, h, CANAL, op=op)] + [rect(40 + i * 76, y + 10 + (i % 3) * 12, 42, 3, WHITE, op=.35) for i in range(14)]


def notice(x, y, w, lines):
    """A Dutch newspaper death notice: white paper, heavy black border, a thin inner rule, centred serif."""
    h = 500
    p = [rect(x, y, w, h, PAPER), rect(x, y, w, h, "none", stroke=INK, sw=12), rect(x + 22, y + 22, w - 44, h - 44, "none", stroke=INK, sw=2)]
    cy = y + 100
    for s, size, gap in lines:
        t, yb = text(x + w / 2, cy, s, "caslon", size, INK, maxw=w - 110, lh=1.18, anchor="middle")
        p.append(t)
        cy = yb + gap
    return p


def poster_notice():
    wl = 548  # the waterline cuts the notice between its lines, so the last ones are read through the water
    body = [rect(0, 0, 1080, 1350, BRICK), rect(0, wl, 1080, 1350 - wl, CANAL)]
    body.append(text(72, 110, "Naaf · six walk-in kiosks · a flat fixed in about 20 minutes", "avm", 26, WHITE)[0])
    body += notice(150, 200, 780, [("In memoriam", 40, 70), ("Gazelle Tour Populair", 62, 58), ("1998 – 2026", 38, 72),
                                   ("Found in the Prinsengracht on Tuesday morning.", 30, 44), ("Last seen locked to a bridge, rear tyre flat.", 30, 44),
                                   ("Survived by a working bell.", 30, 54), ("Rust zacht.", 34, 0)])
    body.append(rect(144, wl, 792, 700 - wl + 6, CANAL, op=.5))
    body += [rect(40 + i * 76, wl + 10 + (i % 3) * 12, 42, 3, WHITE, op=.35) for i in range(14) if not 100 < 40 + i * 76 < 940]
    t, yb = text(72, 960, "Bring it in before it comes to this.", "caslon", 64, WHITE, maxw=930, lh=1.1, tid="n-cta")
    body.append(t)
    body.append(text(72, 1290, FACT, "mono", 17, ALGAE, maxw=940)[0])
    svg("N-poster-notice", 1080, 1350, body)


SLIDES = [
    (1170, "Monday, 08:10. Flat.", "Locked to the bridge. Back tonight, probably.", True),
    (990, "Tuesday. Still flat.", "Someone borrows the bell.", True),
    (760, "Two weeks.", "The lock is the only part anyone wants.", True),
    (330, "March.", "One of the 12,000 to 15,000 a year.", True),
    (1170, "Or: 20 minutes at Naaf.", "Walk in, no booking, six kiosks, 7:00 to 21:00.", False),
]


def carousel():
    for i, (wl, head, sub, sinking) in enumerate(SLIDES, 1):
        body = [rect(0, 0, 1080, 1350, BRICK)]
        body.append(text(1008, 90, f"{i}/5", "mono", 24, WHITE, anchor="end")[0])
        body += b.bike(540, 1170, 420, WHITE if not sinking else "#E7DDD6", upside=False)
        if sinking:
            body += water(wl, 1350 - wl)
        else:
            body += water(1180, 170)
        y = 170 if wl > 600 else 470
        col = WHITE
        t, yb = text(72, y + 60, head, "caslon", 84, col, maxw=930, lh=1.05, tid=f"c{i}-head")
        body.append(t)
        body.append(text(72, yb + 70, sub, "avm", 32, col, maxw=860, lh=1.3)[0])
        if i == 4:
            body.append(text(72, 1300, FACT, "mono", 17, ALGAE, maxw=940)[0])
        svg(f"N-carousel-{i}", 1080, 1350, body)


def storyboard():
    """Three keyframes of a 6-second story: the word surfaces through the waterline as the bike gets fixed."""
    W, H = 3380, 2160
    body = [rect(0, 0, W, H, "#FFFFFF")]
    frames = [(220, 1400, "0.0 s", "Under water: the word is there, murky."),
              (1050, 1150, "2.5 s", "It surfaces through the line; ripples run out (canvas-ui Ripple)."),
              (1700, 900, "5.0 s", "Above the line, clear. 'Back on the street in about 20 minutes.'")]
    for k, (wl, base, t_lbl, cap) in enumerate(frames):
        x0 = 20 + k * 1120
        body.append(rect(x0, 60, 1080, 1920, BRICK))
        body.append(rect(x0, 60 + wl, 1080, 1920 - wl, CANAL))
        body.append(text(x0 + 540, 60 + base, "NAAF", "caslon", 300, WHITE, anchor="middle")[0])
        body.append(rect(x0, 60 + wl, 1080, 1920 - wl, CANAL, op=.78 if base > wl else .0001))
        if k == 1:
            body += [rect(x0 + 120 + i * 90, 60 + wl - 4, 50, 4, WHITE, op=.6) for i in range(10)]
        if k == 2:
            body.append(text(x0 + 72, 60 + 1100, "Back on the street in about 20 minutes.", "caslon", 64, WHITE, maxw=930, lh=1.1)[0])
            body.append(text(x0 + 72, 60 + 1820, "Naaf · six kiosks · no booking", "avm", 30, "#BFD0CA")[0])
        body.append(text(x0, 2050, f"{t_lbl} · {cap}", "hel", 28, "#1C1A1B", maxw=1080)[0])
    body.append(text(60, 2120, "Story, 6 s, 1080×1920. Motion: one rise, exponential ease-out, no bounce. Storyboard only, no video rendered.", "hel", 24, "#6B6865", maxw=3360)[0])
    svg("N-story-board", W, H, body)


def header4():
    W, H = 3380, 540
    INK, MUTE = "#1C1A1B", "#6B6865"
    p = [rect(0, 0, W, H, "#FFFFFF")]
    p.append(text(60, 110, "Naaf, round 4: K pushed further", "helm", 60, INK)[0])
    p.append(text(60, 162, "impeccable 'bolder': amplify what K already owns (the waterline, the newspaper voice), one decisive move, everything else quiet.", "hel", 24, MUTE, maxw=3260)[0])
    cols = [
        ("The move", ["A Dutch newspaper death notice, written for one bike, cut by the waterline. Its last lines are read through the water.",
                      "Skeleton test: without words, a bordered notice half under water still says something was lost."]),
        ("Fact check", ["12,000 to 15,000 bikes a year (Guinness World Records; Waternet, 2015). Waternet says most end up there through theft or vandalism.",
                        "So the copy no longer suggests people throw bikes in for a flat: it tells one bike's story, locked and left."]),
        ("Formats the audit asked for", ["Carousel: each swipe raises the water; slide 5 drops it again, 'Or: 20 minutes at Naaf'.",
                                         "Story: the word surfaces through the line in 6 s (storyboard only)."]),
        ("Audit and critique", ["All 15 Naaf ads: CDS 57 → 68. Format gap closed; objective still 0.37 (mostly traffic).",
                                "P1 a Dutch version of the notice (death notices here are Dutch). P2 no photography yet. Risk: death humour may feel dark; test it."]),
    ]
    x = 60
    for title, lines in cols:
        w = 780
        p.append(rect(x, 220, w - 40, 3, INK))
        p.append(text(x, 274, title, "helm", 28, INK)[0])
        y = 326
        for l in lines:
            t, yb = text(x, y, l, "hel", 22, INK, maxw=w - 80, lh=1.35)
            p.append(t)
            y = yb + 22 * 1.35 + 16
        x += w + 20
    svg("N-0-header", W, H, p)


if __name__ == "__main__":
    poster_notice(); carousel(); storyboard(); header4()
    r3.preview = r3.preview  # same Chrome renderer, real fonts
    prev_dir = HERE / "preview"
    r3.HERE = HERE
    r3.preview(sorted(r3.OUT.glob("*.svg")))
    for f in sorted(r3.OUT.glob("*.svg")):
        print(f.name, f"{f.stat().st_size // 1024} KB")
