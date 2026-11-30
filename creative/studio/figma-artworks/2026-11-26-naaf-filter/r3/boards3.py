#!/usr/bin/env python3
"""Round 3 boards: the method header and the diversity audit board. Run after ../diversity.py."""
import json, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build3 as r3  # noqa: E402

b, text, rect, svg = r3.b, r3.text, r3.rect, r3.svg
INK, MUTE, RED = "#1C1A1B", "#6B6865", "#8E2A2A"


def header():
    W, H = 3000, 1000
    p = [rect(0, 0, W, H, "#FFFFFF")]
    p.append(text(80, 130, "Naaf, round 3: deeper through the skills", "helm", 64, INK)[0])
    p.append(text(80, 188, "impeccable new-work method · ui-ux-pro-max identity rules · creative-diversity-audit · canvas-ui and bencho for motion · example data, nothing paid or downloaded",
                  "hel", 26, MUTE, maxw=2840)[0])
    cols = [
        ("1 · The rut (impeccable)", 640, [
            "Mechanism: a walk-in kiosk fixes your bike while you wait, about 20 minutes, no booking.",
            "Scene: a commuter with a flat at 8:10, on the way to the station.",
            "Category rut: wheel or spanner badge, bold sans, red and blue (ui-ux-pro-max brief for 'bike repair' returns exactly this).",
            "Its predictable opposite: a boutique bike studio, cream, serif, lifestyle photos.",
            "Literal reading of the name (hub): spent in round 2, so out of this list."]),
        ("2 · Seven things the audience knows by heart", 700, [
            "1 puncture patch kit (material) · 2 tyre sidewall markings (notation) · 3 canal bike fishing (place, ritual) · 4 station departure board (screen) · 5 hand-painted bike-shop window (lettering) · 6 bike-garage claim ticket (paper) · 7 road marking (built in round 2).",
            "Five material families, so the list did not stop at the first obvious object.",
            "The roll: local seed 1774738316 over 1 to 6 assigned the claim ticket. impeccable's own concept-seed and its catalog of challengers are a paid service, so no challengers were dealt; disclosed, not skipped."]),
        ("3 · The hand", 760, [
            "T · Claim ticket: assigned by the roll. Your bike checks in like a bike in a station garage; the ticket is the brand.",
            "P · Patch kit: my pick (top of my list). Every patch carries the street where the flat happened.",
            "K · Canal: third grounded direction. The city fishes bikes out of the canals; Naaf is the cheaper ending.",
            "Canon: the category standard played straight, the standing exit. Never recommended, always available."]),
        ("4 · What the audit asked for", 620, [
            "Before this round, 5 Naaf ads: every one outcome-led or proof-led, every CTA 'walk in', every objective traffic (CDS 29).",
            "So each direction got a different angle, hook, CTA and objective. After: 12 ads, CDS 57 (moderate).",
            "Still thin: no video or carousel, no photography, almost all traffic. Next round should fill those."]),
    ]
    x = 80
    for title, w, lines in cols:
        p.append(rect(x, 250, w, 3, INK))
        p.append(text(x, 310, title, "helm", 30, INK)[0])
        y = 370
        for l in lines:
            t, yb = text(x, y, l, "hel", 23, INK, maxw=w - 30, lh=1.35)
            p.append(t)
            y = yb + 23 * 1.35 + 16
        x += w + 60
    p.append(text(80, 950, "Picks: a yes or no with a reason for T, P, K and the canon. They go to picks.json and the next round reads them first.",
                  "hel", 24, MUTE, maxw=2840)[0])
    svg("0-header3", W, H, p)


def audit_board():
    d = json.load(open(HERE.parent / "diversity.json"))
    W, H = 1800, 900
    p = [rect(0, 0, W, H, "#FFFFFF")]
    p.append(text(80, 110, "Creative diversity audit, all Naaf ads", "helm", 48, INK)[0])
    p.append(text(80, 160, "CDI per dimension = unique ÷ possible × evenness. Under 0.40 is a gap. Public track, no spend data; persona left unscored.", "hel", 22, MUTE, maxw=1640)[0])
    names = {"format": "Format", "angle": "Concept angle", "hook": "Hook", "proof": "Social proof", "cta": "CTA", "aesthetic": "Visual aesthetic", "objective": "Objective"}
    y = 250
    p.append(text(420, y - 30, "before (5 ads, CDS {})".format(d["before"]["cds"]), "hel", 20, MUTE)[0])
    p.append(text(1020, y - 30, "after (12 ads, CDS {})".format(d["after"]["cds"]), "hel", 20, MUTE)[0])
    for dim, label in names.items():
        p.append(text(80, y + 28, label, "helm", 26, INK)[0])
        for col, key in ((420, "before"), (1020, "after")):
            v = d[key]["dims"][dim]["cdi"]
            p.append(rect(col, y, 500, 36, "#EEEDEA", rx=4))
            p.append(rect(col, y, max(4, 500 * v), 36, RED if v < .4 else "#2F5E4E", rx=4))
            p.append(rect(col + 200, y - 4, 2, 44, INK, op=.5))
            p.append(text(col + 512, y + 27, f"{v:.2f}", "mono", 20, INK)[0])
        y += 80
    p.append(text(80, y + 30, "Line at 0.40: below it the dimension needs new work. Red after this round: format (no video, no carousel) and objective (mostly traffic).", "hel", 22, INK, maxw=1640)[0])
    svg("0-audit", W, H, p)


if __name__ == "__main__":
    header(); audit_board()
    r3.preview([r3.OUT / "0-header3.svg", r3.OUT / "0-audit.svg"])
    print("ok")
