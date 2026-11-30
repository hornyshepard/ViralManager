#!/usr/bin/env python3
"""Creative diversity audit (external/creative-diversity-audit) on every Naaf ad piece so far.
CDI per dimension = (unique ÷ max possible) × evenness; evenness = Shannon H ÷ ln(unique) (1 when unique is 1 → 0).
Public track only, no spend: CDS shown, PWDS not computed. Tags are what each piece shows, by hand."""
import json, math
from collections import Counter

MAX = {"format": 6, "angle": 7, "hook": 12, "proof": 9, "cta": 6, "aesthetic": 6, "objective": 6}
W = {"angle": .20, "hook": .15, "format": .15, "proof": .15, "cta": .10, "aesthetic": .10, "objective": .05}  # persona .10 unscored
ADS = [
 ("r1 poster", "static", "outcome", "question", "none", "direct-specific", "flat-vector-type", "traffic"),
 ("r1 story", "story", "proof", "number", "usage-data", "direct-specific", "flat-vector-type", "traffic"),
 ("r2 A hub", "static", "outcome", "statement", "usage-data", "direct-specific", "flat-vector-type", "traffic"),
 ("r2 B upside", "static", "outcome", "paradox-image", "none", "direct-specific", "material-texture", "traffic"),
 ("r2 C kiosk", "static", "comparison", "number", "usage-data", "direct-urgent", "screen-ui", "traffic"),
 ("r3 T poster", "static", "education", "object", "none", "soft-value", "material-texture", "traffic"),
 ("r3 T story", "story", "education", "personal-address", "none", "direct-urgent", "material-texture", "traffic"),
 ("r3 P poster", "static", "proof", "list", "customer-story", "engagement", "material-texture", "engagement"),
 ("r3 P story", "story", "problem", "situation", "customer-story", "direct-specific", "material-texture", "traffic"),
 ("r3 K poster", "static", "comparison", "surprising-fact", "public-data", "soft-value", "flat-vector-type", "awareness"),
 ("r3 K story", "story", "category-shift", "surprising-fact", "public-data", "soft-value", "flat-vector-type", "awareness"),
 ("canon", "static", "outcome", "statement", "none", "direct-general", "flat-vector-type", "traffic"),
 ("r4 K notice", "static", "problem", "borrowed-format", "public-data", "soft-urgent", "editorial-print", "awareness"),
 ("r4 K carousel", "carousel", "problem", "time-stamp", "public-data", "direct-specific", "flat-vector-type", "traffic"),
 ("r4 K story (storyboard)", "video", "outcome", "motion-reveal", "none", "soft-value", "type-only", "awareness"),
]
DIMS = ["format", "angle", "hook", "proof", "cta", "aesthetic", "objective"]


def cdi(values, dim):
    c = Counter(values); u = len(c); n = len(values)
    if u <= 1:
        return 0.0, c
    h = -sum(v / n * math.log(v / n) for v in c.values())
    return round(u / MAX[dim] * h / math.log(u), 2), c


def run(rows, label):
    out = {"label": label, "n": len(rows), "dims": {}}
    cds = 0
    for i, d in enumerate(DIMS):
        score, c = cdi([r[i + 1] for r in rows], d)
        out["dims"][d] = {"cdi": score, "counts": dict(c), "gap": score < .40}
        cds += W[d] * score
    out["cds"] = round(100 * cds / sum(W.values()))
    return out


before = run(ADS[:5], "before round 3 (5 pieces: below the 10-piece minimum, direction only)")
r3 = run(ADS[:12], "after round 3 (12 pieces)")
after = run(ADS, "after round 4 (15 pieces)")
json.dump({"before": before, "r3": r3, "after": after}, open("diversity.json", "w"), indent=1)
for r in (before, r3, after):
    print(r["label"], "CDS", r["cds"])
    for d, v in r["dims"].items():
        print(f"  {d:10} {v['cdi']:.2f} {'GAP' if v['gap'] else ''} {v['counts']}")
